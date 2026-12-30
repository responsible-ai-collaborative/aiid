import { GraphQLObjectType, GraphQLSchema } from 'graphql';
import { shield, deny } from 'graphql-shield';
import { applyMiddleware } from 'graphql-middleware';
import { ObjectIdScalar } from './scalars';
import { apiAccessMiddleware } from './apiAccess';
import { userFieldVisibilityMiddleware } from './userFieldVisibility';
import { auditMiddleware } from './audit';

import {
    queryFields as quickAddsQueryFields,
    mutationFields as quickAddsMutationFields,
    permissions as quickAddsPermissions,
} from './fields/quickadds';

import {
    queryFields as reportsQueryFields,
    mutationFields as reportsMutationFields,
    permissions as reportsPermissions
} from './fields/reports';

import {
    queryFields as entitiesQueryFields,
    mutationFields as entitiesMutationFields,
    permissions as entitiesPermissions
} from './fields/entities';

import {
    queryFields as usersQueryFields,
    mutationFields as usersMutationFields,
    permissions as usersPermissions
} from './fields/users';

import {
    queryFields as editorConsoleQueryFields,
    mutationFields as editorConsoleMutationFields,
    permissions as editorConsolePermissions
} from './fields/editorConsole';

import {
    queryFields as incidentsQueryFields,
    mutationFields as incidentsMutationFields,
    permissions as incidentsPermissions
} from './fields/incidents';

import {
  queryFields as submissionsQueryFields,
  mutationFields as submissionsMutationFields,
  permissions as submissionsPermissions
} from './fields/submissions';

import {
  queryFields as entity_relationshipsQueryFields,
  mutationFields as entity_relationshipsMutationFields,
  permissions as entity_relationshipsPermissions
} from './fields/entity_relationships';

import {
    queryFields as classificationsQueryFields,
    mutationFields as classificationsMutationFields,
    permissions as classificationsPermissions
} from './fields/classifications';

import {
    queryFields as taxaQueryFields,
    permissions as taxaPermissions
} from './fields/taxa';

import {
    queryFields as candidatesQueryFields,
    mutationFields as candidatesMutationFields,
    permissions as candidatesPermissions
} from './fields/candidates';

import {
    queryFields as subscriptionsQueryFields,
    mutationFields as subscriptionsMutationFields,
    permissions as subscriptionsPermissions
} from './fields/subscriptions';

import {
    queryFields as duplicatesQueryFields,
    mutationFields as duplicatesMutationFields,
    permissions as duplicatesPermissions
} from './fields/duplicates';

import {
    queryFields as notificationsQueryFields,
    permissions as notificationsPermissions
} from './fields/notifications';

import {
    queryFields as reportsHistoryQueryFields,
    permissions as reportsHistoryPermissions
} from './fields/reportsHistory';

import {
    queryFields as incidentsHistoryQueryFields,
    permissions as incidentsHistoryPermissions,
} from './fields/incidentsHistory';

import {
    queryFields as checklistsQueryFields,
    mutationFields as checklistsMutationFields,
    permissions as checklistsPermissions
} from './fields/checklists';

import {
    queryFields as entityDuplicatesQueryFields,
    permissions as entityDuplicatesPermissions
} from './fields/entityDuplicates';

import {
    queryFields as apiUsageQueryFields,
    permissions as apiUsagePermissions
} from './fields/apiUsage';

import {
    queryFields as semanticSearchQueryFields,
    permissions as semanticSearchPermissions
} from './fields/semanticSearch';

export const getSchema = () => {

    const query = new GraphQLObjectType({
        name: 'Query',
        fields: {
            ObjectId: {
                type: ObjectIdScalar,
                description: 'Custom scalar for MongoDB ObjectID',
            },
            ...quickAddsQueryFields,
            ...reportsQueryFields,
            ...incidentsQueryFields,
            ...entitiesQueryFields,
            ...usersQueryFields,
            ...submissionsQueryFields,
            ...editorConsoleQueryFields,
            ...entity_relationshipsQueryFields,
            ...classificationsQueryFields,
            ...taxaQueryFields,
            ...candidatesQueryFields,
            ...subscriptionsQueryFields,
            ...duplicatesQueryFields,
            ...notificationsQueryFields,
            ...reportsHistoryQueryFields,
            ...incidentsHistoryQueryFields,
            ...checklistsQueryFields,
            ...entityDuplicatesQueryFields,
            ...apiUsageQueryFields,
            ...semanticSearchQueryFields,
        }
    });

    const mutation = new GraphQLObjectType({
        name: 'Mutation',
        fields: {
            ...quickAddsMutationFields,
            ...reportsMutationFields,
            ...incidentsMutationFields,
            ...entitiesMutationFields,
            ...usersMutationFields,
            ...submissionsMutationFields,
            ...editorConsoleMutationFields,
            ...entity_relationshipsMutationFields,
            ...classificationsMutationFields,
            ...candidatesMutationFields,
            ...subscriptionsMutationFields,
            ...duplicatesMutationFields,
            ...checklistsMutationFields,
        }
    });

    const schema = new GraphQLSchema({
        query,
        mutation,
    })

    /**
     * Configures permissions for the GraphQL API using graphql-shield.
     * 
     * The `shield` function is used to define the permissions for queries and mutations, with default access set to deny (`deny`).
     * Permissions are then selectively granted using specific permissions configurations (e.g., `quickAddsPermissions`, `reportsPermissions`).
     * 
     * @constant
     * @type {RuleTree}
     * 
     * @property {Object} Query - Permissions for Query fields. All fields are denied access by default, with specific permissions set explicitly.
     * @property {Object} Mutation - Permissions for Mutation fields. All fields are denied access by default, with specific permissions set explicitly.
     * @property {boolean} allowExternalErrors - Determines whether to allow external errors to be displayed. Set to `true` or based on the environment.
     *                                           This helps in debugging by providing more detailed error messages during development.
     */
    const permissions = shield(
        {
            Query: {
                "*": deny,
                ...quickAddsPermissions.Query,
                ...reportsPermissions.Query,
                ...incidentsPermissions.Query,
                ...entitiesPermissions.Query,
                ...usersPermissions.Query,
                ...submissionsPermissions.Query,
                ...editorConsolePermissions.Query,
                ...entity_relationshipsPermissions.Query,
                ...classificationsPermissions.Query,
                ...taxaPermissions.Query,
                ...candidatesPermissions.Query,
                ...subscriptionsPermissions.Query,
                ...duplicatesPermissions.Query,
                ...notificationsPermissions.Query,
                ...reportsHistoryPermissions.Query,
                ...incidentsHistoryPermissions.Query,
                ...checklistsPermissions.Query,
                ...entityDuplicatesPermissions.Query,
                ...apiUsagePermissions.Query,
                ...semanticSearchPermissions.Query,
            },
            Mutation: {
                "*": deny,
                ...quickAddsPermissions.Mutation,
                ...reportsPermissions.Mutation,
                ...incidentsPermissions.Mutation,
                ...entitiesPermissions.Mutation,
                ...usersPermissions.Mutation,
                ...submissionsPermissions.Mutation,
                ...editorConsolePermissions.Mutation,
                ...entity_relationshipsPermissions.Mutation,
                ...classificationsPermissions.Mutation,
                ...candidatesPermissions.Mutation,
                ...subscriptionsPermissions.Mutation,
                ...duplicatesPermissions.Mutation,
                ...checklistsPermissions.Mutation
            },
        },
        {
            allowExternalErrors: process.env.NODE_ENV !== 'production',
        }
    );

    /**
     * `apiAccessMiddleware` is listed first so it wraps `permissions`: the login
     * requirement is evaluated before any role rule, and a logged-out caller
     * gets the actionable `API_LOGIN_REQUIRED` error instead of shield's generic
     * "not authorized". It also means shield's `allowExternalErrors` setting,
     * which governs errors raised inside its own chain, cannot mask it in
     * production.
     *
     * `userFieldVisibilityMiddleware` wraps individual `User` fields rather than
     * root fields, so its position relative to the other two does not matter;
     * it withholds an account's API-block state from other non-admin users.
     * SEE: server/userFieldVisibility.ts
     *
     * `auditMiddleware` comes last, inside `permissions`, so it only runs mutations the caller
     * may make. It logs each record they change. SEE: server/audit.ts
     */
    const schemaWithAuth = applyMiddleware(schema, apiAccessMiddleware, userFieldVisibilityMiddleware, permissions, auditMiddleware)

    return schemaWithAuth;
}
