import { hasSession } from '#lib/auth/guard.server.js';
import { announceSetup } from '#lib/auth/setup.server.js';
import {
	canEditConfig,
	configWriteProblem,
	createConfigIfMissing,
	getConfig,
	readAdmin,
	readEventsHash,
	readMcpHash,
	readNotify,
	readPageAuth,
	readSettings,
	readUnusedEnv
} from '#lib/config/load.server.js';
import { appliedAppearance, DEFAULTS } from '#lib/theme/appearance.js';
import { levelOf } from '#lib/assistant/reads.js';

/**
 * La page ne reçoit les sources qu'une session ouverte, et jamais la valeur d'un secret.
 */
export function load({ cookies, setHeaders, locals }) {
	setHeaders({ 'cache-control': 'no-store' });
	const { config } = getConfig();
	const base = {
		title: config.title,
		appearance: appliedAppearance({ ...DEFAULTS, ...config.appearance }),
		// Comment la visite a été jugée : son adresse est celle du visiteur, rien d'autre ne sort.
		visit: locals.visit
	};
	// De l'extérieur, la page des clés reste fermée, mot de passe ou pas.
	if (locals.zone === 'outside') return { ...base, state: /** @type {const} */ ('outside') };
	if (!canEditConfig()) {
		createConfigIfMissing();
		if (!canEditConfig()) {
			return {
				...base,
				state: /** @type {const} */ ('readonly'),
				readonlyReason: configWriteProblem()
			};
		}
	}
	const admin = readAdmin();
	// Premier lancement : le code part au journal (s'il n'y est pas déjà), la page le demande.
	if (!admin) {
		announceSetup();
		return { ...base, state: /** @type {const} */ ('unset') };
	}
	if (!hasSession(cookies)) return { ...base, state: /** @type {const} */ ('login') };
	const pageAuth = readPageAuth();
	return {
		...base,
		state: /** @type {const} */ ('open'),
		boardReady: (config.layouts?.desktop?.widgets?.length ?? 0) > 0,
		// Posé par le conteneur : la page ne peut pas le changer, elle dit où le faire.
		adminFixed: admin.fixed,
		pageAuth: {
			active: !!pageAuth,
			fixed: !!pageAuth?.fixed,
			kind: pageAuth?.plain ? 'plain' : pageAuth?.hash ? 'hash' : null
		},
		...readSettings(),
		// Les destinations des notifications : leurs réglages, et de leurs secrets seulement s'ils sont définis.
		notify: readNotify(),
		// Le MCP de l'assistant : un jeton existe-t-il (jamais lui), et son niveau.
		mcp: { active: !!readMcpHash(), level: levelOf(config.assistant?.mcp?.level) },
		// Le webhook d'événements entrants (`/api/events`) : un jeton existe-t-il (jamais lui).
		eventsWebhook: { active: !!readEventsHash() },
		// Noms des variables `.env` qui ne sont plus nommées dans le YAML (jamais leurs valeurs).
		unusedEnv: readUnusedEnv()
	};
}
