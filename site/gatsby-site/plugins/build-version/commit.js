const { execFileSync } = require('child_process');

// The commit being built: GATSBY_COMMIT_SHA, which CI sets, or else the checkout's HEAD, so
// local builds show it in the footer too. Null when neither is available (no git, not a checkout).
const buildCommit = ({ env = process.env, cwd = process.cwd() } = {}) => {
  if (env.GATSBY_COMMIT_SHA) {
    return env.GATSBY_COMMIT_SHA;
  }

  try {
    const head = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();

    return /^[0-9a-f]{40}$/.test(head) ? head : null;
  } catch {
    return null;
  }
};

module.exports = { buildCommit };
