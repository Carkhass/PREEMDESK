import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { Http, Severity } from './common.js';

/** Le socket monté dans le conteneur, ou un proxy de socket joint par HTTP. */
const DockerAddress = v.union([
	Http,
	v.pipe(
		v.string(),
		v.regex(/^unix:\/\/\/\S+$/, () => t('attendu unix:///chemin/du/socket ou une adresse http://'))
	)
]);

/** @type {import('./common.js').Source} */
export default {
	id: 'docker',
	name: 'Docker',
	group: 'Infrastructure',
	help: 'Conteneurs Docker par le socket, sans Portainer ; tuiles déclarées par étiquettes.',
	fields: [
		{
			key: 'url',
			label: 'Socket ou proxy',
			kind: 'text',
			placeholder: 'unix:///var/run/docker.sock',
			help: 'Le socket monté en lecture seule, ou un proxy de socket (http://socket-proxy:2375).'
		},
		{ key: 'ignore', label: 'Conteneurs à ignorer', kind: 'list' }
	],
	schema: v.object({
		url: v.optional(DockerAddress, 'unix:///var/run/docker.sock'),
		ignore: v.optional(v.array(v.string())),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Conteneurs Docker sans Portainer : le socket monté en lecture seule, ou un proxy de socket. Les étiquettes preemdesk.* des conteneurs ajoutent leurs tuiles à Services.',
		url: 'unix:///var/run/docker.sock (défaut), ou un proxy de socket : http://socket-proxy:2375, avec CONTAINERS=1 et INFO=1.',
		ignore: "Conteneurs à ignorer : ceux qu'on arrête exprès."
	},
	severity: 'critical',
	machine: 'hôte Docker',
	cards: ['containers'],
	metrics: ['docker.containers']
};
