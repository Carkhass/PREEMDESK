import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'minio',
	address: 'http://192.0.2.41:9000',
	name: 'MinIO / Garage S3',
	group: 'Infrastructure',
	help: 'Stockage objet S3 (MinIO ou Garage) : santé des nœuds/disques, quota utilisé et buckets dans la carte Fichiers // Sync & S3.',
	fields: [
		{
			key: 'url',
			label: 'Adresse S3 ou Admin',
			kind: 'url',
			required: true,
			placeholder: 'http://192.168.1.41:9000'
		},
		{
			key: 'key',
			label: 'Jeton métriques / Admin Bearer (optionnel)',
			kind: 'secret',
			env: 'MINIO_METRICS_TOKEN',
			help: 'Jeton Bearer pour /minio/v2/metrics/cluster (MINIO_PROMETHEUS_AUTH_TYPE) ou API Admin Garage (:3903).'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: v.optional(Secret),
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'MinIO ou Garage S3 : lit `/minio/v2/metrics/cluster` + `/minio/health/cluster` pour MinIO, ou `/v1/status` + `/v1/bucket?list` pour Garage.',
		key: 'Jeton Bearer optionnel si les métriques MinIO ou l’API Admin Garage sont protégées.'
	},
	severity: 'warning',
	probe: (values) => {
		/** @type {Record<string, string>} */
		const headers = values.key ? { Authorization: `Bearer ${values.key}` } : {};
		return {
			url: `${String(values.url).replace(/\/+$/, '')}/minio/health/cluster`,
			headers,
			insecure: values.insecure === true
		};
	},
	machine: 'Stockage S3',
	cards: ['sync']
};
