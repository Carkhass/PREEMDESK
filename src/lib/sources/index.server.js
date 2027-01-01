/**
 * Ce que certaines sources font seulement côté serveur, à côté de leur fiche : un test qui ne passe
 * pas par HTTP (`probe`), ou un ménage après le test (`afterProbe`).
 */
import * as gallery from './gallery.server.js';
import * as docker from './docker.server.js';
import * as freebox from './freebox.server.js';
import * as frigate from './frigate.server.js';
import * as glances from './glances.server.js';
import * as nut from './nut.server.js';
import * as snmp from './snmp.server.js';
import * as zabbix from './zabbix.server.js';
import * as apcupsd from './apcupsd.server.js';
import * as silo from './silo.server.js';
import * as shelly from './shelly.server.js';
import * as pihole from './pihole.server.js';
import * as truenas from './truenas.server.js';
import * as synology from './synology.server.js';
import * as bambulab from './bambulab.server.js';
import * as jetkvm from './jetkvm.server.js';
import * as duplicati from './duplicati.server.js';
import * as kopia from './kopia.server.js';
import * as minio from './minio.server.js';
import * as ollama from './ollama.server.js';
import * as wgeasy from './wgeasy.server.js';
import * as github from './github.server.js';
import { probeFor } from './downloader.server.js';

/**
 * @type {Record<string, {
 *   probe?: (values: Record<string, unknown>, readError: (error: unknown) => string) => Promise<{ ok: boolean, message: string }>,
 *   afterProbe?: (values: Record<string, unknown>, body: string, timeoutMs: number) => Promise<void>
 * }>}
 */
export const SERVER_PARTS = {
	docker,
	gallery,
	freebox,
	frigate,
	glances,
	nut,
	snmp,
	zabbix,
	apcupsd,
	silo,
	shelly,
	pihole,
	truenas,
	synology,
	bambulab,
	jetkvm,
	duplicati,
	kopia,
	minio,
	ollama,
	wgeasy,
	github,
	transmission: { probe: probeFor('transmission') },
	deluge: { probe: probeFor('deluge') },
	sabnzbd: { probe: probeFor('sabnzbd') },
	nzbget: { probe: probeFor('nzbget') }
};
