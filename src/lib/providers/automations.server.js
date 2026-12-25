import { openAddress } from '#lib/config/instances.js';
import { mapGitlab, mapN8n, mapWoodpecker } from './automations.js';

/**
 * Lit une source CI ou automatisation (`gitlab`, `woodpecker`, `n8n`).
 * @param {import('#lib/config/instances.js').Instance} inst
 * @param {(url: string, options?: any) => Promise<any>} json
 */
export async function readAutomationInstance(inst, json) {
	const cfg = inst.config ?? {};
	const base = String(cfg.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(cfg.insecure);
	const href = openAddress(cfg);

	if (inst.kind === 'gitlab') {
		const headers = { 'PRIVATE-TOKEN': String(cfg.key ?? '') };
		const [projects, runners] = await Promise.all([
			json(
				`${base}/api/v4/projects?membership=true&simple=true&order_by=last_activity_at&per_page=10`,
				{
					headers,
					insecure,
					label: inst.name
				}
			),
			json(`${base}/api/v4/runners?per_page=20`, { headers, insecure, label: inst.name }).catch(
				() => []
			)
		]);
		const list = Array.isArray(projects) ? projects.slice(0, 8) : [];
		const entries = await Promise.all(
			list.map(async (project) => ({
				project,
				pipelines: await json(`${base}/api/v4/projects/${project.id}/pipelines?per_page=1`, {
					headers,
					insecure,
					label: inst.name
				}).catch(() => [])
			}))
		);
		return mapGitlab(entries, Array.isArray(runners) ? runners : [], inst.name, { href });
	}

	if (inst.kind === 'woodpecker') {
		const headers = { Authorization: `Bearer ${String(cfg.key ?? '')}` };
		const repos = await json(`${base}/api/user/repos?active=true`, {
			headers,
			insecure,
			label: inst.name
		});
		const list = (Array.isArray(repos) ? repos : [])
			.filter((r) => r?.active !== false)
			.slice(0, 10);
		const entries = await Promise.all(
			list.map(async (repo) => ({
				repo,
				pipelines: await json(`${base}/api/repos/${repo.id}/pipelines?per_page=1`, {
					headers,
					insecure,
					label: inst.name
				}).catch(() => [])
			}))
		);
		return mapWoodpecker(entries, inst.name, { href });
	}

	// n8n
	const headers = { 'X-N8N-API-KEY': String(cfg.key ?? '') };
	const [wfs, execs] = await Promise.all([
		json(`${base}/api/v1/workflows?limit=30`, { headers, insecure, label: inst.name }),
		json(`${base}/api/v1/executions?limit=25`, { headers, insecure, label: inst.name }).catch(
			() => ({
				data: []
			})
		)
	]);
	const workflows = Array.isArray(wfs?.data) ? wfs.data : Array.isArray(wfs) ? wfs : [];
	const executions = Array.isArray(execs?.data) ? execs.data : Array.isArray(execs) ? execs : [];
	return mapN8n(workflows, executions, inst.name, { href });
}
