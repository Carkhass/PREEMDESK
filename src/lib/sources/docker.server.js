import { t } from '#lib/i18n/t.js';
import { request } from '#lib/providers/http.server.js';
import { DOCKER_SOCKET, dockerEndpoint } from '#lib/providers/portainer.js';

/**
 * Le socket ne passe pas par une adresse HTTP ordinaire : le test lit la version de Docker, puis la
 * liste des conteneurs, celle que la carte lira.
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probe(values, readError) {
	const { base, settings } = dockerEndpoint(String(values.url || DOCKER_SOCKET));
	const { label, ...options } = settings;
	try {
		const version = await request(`${base}/version`, { ...options, timeoutMs: 4000 });
		if (version.status !== 200)
			return {
				ok: false,
				message: t('{label} a répondu HTTP {status}', { label, status: version.status })
			};
		const list = await request(`${base}/containers/json?all=1`, { ...options, timeoutMs: 4000 });
		if (list.status !== 200) {
			return {
				ok: false,
				message: t('liste des conteneurs refusée (HTTP {status}) : CONTAINERS=1 sur le proxy ?', {
					status: list.status
				})
			};
		}
		const count = JSON.parse(list.body).length;
		const engine = JSON.parse(version.body).Version ?? '?';
		return {
			ok: true,
			message: t('connecté en {ms} ms · Docker {engine} · {count} conteneurs', {
				ms: version.ms,
				engine,
				count
			})
		};
	} catch (error) {
		const code = /** @type {any} */ (error)?.code;
		if (code === 'ENOENT')
			return { ok: false, message: t('socket introuvable : est-il monté dans le conteneur ?') };
		if (code === 'EACCES')
			return { ok: false, message: t('socket illisible : droits du compte de Preemdesk') };
		return { ok: false, message: readError(error) };
	}
}
