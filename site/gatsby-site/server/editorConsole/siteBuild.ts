import axios from "axios";

/**
 * The state of the staging and production deploy workflows, and starting one, for the editor
 * console's "What's live" panel.
 *
 * Uses the same settings as the Prismic webhook (SEE: netlify/functions/prismicWebhook.ts and
 * site/docs/PRISMIC.md): `GITHUB_OWNER`, `GITHUB_REPO`, and `GITHUB_TOKEN`, a token with the
 * `workflow` and `repo` scopes. Without them the panel says builds can't be shown or started.
 */

export const ENVIRONMENTS = [
    { name: 'staging', branch: 'staging' },
    { name: 'production', branch: 'main' },
] as const;

const ACTIVE_STATUSES = ['queued', 'in_progress', 'waiting', 'requested', 'pending'];

const CACHE_MS = 60 * 1000;

const cache = new Map<string, { at: number, value: unknown }>();

const settings = () => {

    const { GITHUB_OWNER, GITHUB_REPO, GITHUB_TOKEN } = process.env;

    return GITHUB_OWNER && GITHUB_REPO && GITHUB_TOKEN ? { owner: GITHUB_OWNER, repo: GITHUB_REPO, token: GITHUB_TOKEN } : null;
}

const github = async (path: string) => {

    const { owner, repo, token } = settings()!;

    const response = await axios.get(`https://api.github.com/repos/${owner}/${repo}${path}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'aiid-editor-console' },
        timeout: 8000,
    });

    return response.data;
}

const cached = async <T>(key: string, load: () => Promise<T>, fresh = false): Promise<T> => {

    const hit = cache.get(key);

    if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.value as T;

    const value = await load();

    cache.set(key, { at: Date.now(), value });

    return value;
}

export const clearBuildStatusCache = () => cache.clear();

/** The values a cron field allows, from `*`, `a`, `a-b`, `*\/n`, `a-b/n`, and lists of those. */
const cronValues = (field: string, min: number, max: number) => {

    const values = new Set<number>();

    for (const part of field.split(',')) {

        const [range, stepText] = part.split('/');

        const step = stepText ? parseInt(stepText, 10) : 1;

        let [start, end] = [min, max];

        if (range !== '*') {

            const [a, b] = range.split('-').map((n) => parseInt(n, 10));

            start = a;

            end = stepText && b === undefined ? max : (b ?? a);
        }

        if ([start, end, step].some((n) => !Number.isFinite(n)) || step < 1) throw new Error(`Unsupported cron field: ${field}`);

        for (let value = start; value <= end; value += step) values.add(value);
    }

    return values;
}

/** The first time after `after` matching a five-field cron expression, in UTC as GitHub runs them. */
export const nextCronTime = (expression: string, after: Date): Date | null => {

    const fields = expression.trim().split(/\s+/);

    if (fields.length !== 5) return null;

    const [minutes, hours, days, months, weekdays] = [
        cronValues(fields[0], 0, 59),
        cronValues(fields[1], 0, 23),
        cronValues(fields[2], 1, 31),
        cronValues(fields[3], 1, 12),
        new Set([...cronValues(fields[4], 0, 7)].map((day) => day % 7)),
    ];

    const dayRestricted = fields[2] !== '*';

    const weekdayRestricted = fields[4] !== '*';

    const start = new Date(Math.floor(after.getTime() / 60000) * 60000 + 60000);

    for (let offset = 0; offset < 400; offset++) {

        const day = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + offset));

        if (!months.has(day.getUTCMonth() + 1)) continue;

        const dayMatch = days.has(day.getUTCDate());

        const weekdayMatch = weekdays.has(day.getUTCDay());

        // As in cron: when both are restricted, either one matching is enough.
        if (!(dayRestricted && weekdayRestricted ? dayMatch || weekdayMatch : dayMatch && weekdayMatch)) continue;

        for (const hour of [...hours].sort((a, b) => a - b)) {

            for (const minute of [...minutes].sort((a, b) => a - b)) {

                const time = new Date(day.getTime() + (hour * 60 + minute) * 60000);

                if (time >= start) return time;
            }
        }
    }

    return null;
}

const nextScheduled = async (environment: typeof ENVIRONMENTS[number]) => {

    const file = await github(`/contents/.github/workflows/${environment.name}.yml?ref=${environment.branch}`);

    const source = Buffer.from(file.content || '', 'base64').toString('utf8');

    const now = new Date();

    const times = [...source.matchAll(/cron:\s*["']([^"']+)["']/g)]
        .map((match) => nextCronTime(match[1], now))
        .filter((time): time is Date => time !== null);

    return times.length ? new Date(Math.min(...times.map((time) => time.getTime()))) : null;
}

const workflowStatus = async (environment: typeof ENVIRONMENTS[number], fresh = false) => cached(`status:${environment.name}`, async () => {

    const { workflow_runs: runs = [] } = await github(`/actions/workflows/${environment.name}.yml/runs?per_page=10`);

    const last = runs[0];

    let next_scheduled: Date | null = null;

    try {

        next_scheduled = await nextScheduled(environment);
    }
    catch (e) {

        console.error(e);
    }

    return {
        environment: environment.name,
        branch: environment.branch,
        in_progress: runs.some((run: { status: string }) => ACTIVE_STATUSES.includes(run.status)),
        last_run: last ? {
            status: last.status,
            conclusion: last.conclusion,
            event: last.event,
            started_at: last.run_started_at || last.created_at,
            updated_at: last.updated_at,
            url: last.html_url,
        } : null,
        next_scheduled,
        error: null as string | null,
    };
}, fresh);

export const getSiteBuildStatus = async () => {

    if (!settings()) return { configured: false, workflows: [] };

    const workflows = await Promise.all(ENVIRONMENTS.map(async (environment) => {

        try {

            return await workflowStatus(environment);
        }
        catch (e) {

            console.error(e);

            return { environment: environment.name, branch: environment.branch, in_progress: false, last_run: null, next_scheduled: null, error: 'unavailable' };
        }
    }));

    return { configured: true, workflows };
}

export const triggerSiteBuild = async (args: { environment: string }) => {

    const environment = ENVIRONMENTS.find((env) => env.name === args.environment);

    if (!environment) throw new Error(`Unknown environment: ${args.environment}`);

    const config = settings();

    if (!config) throw new Error('Builds cannot be started: GITHUB_OWNER, GITHUB_REPO and GITHUB_TOKEN are not set');

    const status = await workflowStatus(environment, true);

    if (status.in_progress) {

        return { ok: false, message: 'already_running' };
    }

    await axios.post(
        `https://api.github.com/repos/${config.owner}/${config.repo}/actions/workflows/${environment.name}.yml/dispatches`,
        { ref: environment.branch, inputs: { 'skip-cache': true } },
        { headers: { Authorization: `Bearer ${config.token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'aiid-editor-console' }, timeout: 8000 }
    );

    clearBuildStatusCache();

    return { ok: true, message: null };
}
