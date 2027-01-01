/**
 * Les sources que Preemdesk sait lire : une fiche par service (voir common.js). Tout ce qui les liste
 * (catalogue des réglages, schéma du YAML, tests de connexion, gravités, descriptions des clés) se
 * déduit d'ici. L'ordre est celui du catalogue.
 */
import { language } from '#lib/i18n/t.js';
import { COMMON_HELP_EN, COMMON_LABELS_EN, GROUPS_EN, SOURCES_EN } from './sources.en.js';
import adguard from './adguard.js';
import audiobookshelf from './audiobookshelf.js';
import caddy from './caddy.js';
import npm from './npm.js';
import traefik from './traefik.js';
import cloudflare from './cloudflare.js';
import docker from './docker.js';
import freebox from './freebox.js';
import opnsense from './opnsense.js';
import unifi from './unifi.js';
import openwrt from './openwrt.js';
import snmp from './snmp.js';
import frigate from './frigate.js';
import homeassistant from './homeassistant.js';
import jellyfin from './jellyfin.js';
import emby from './emby.js';
import silo from './silo.js';
import plex from './plex.js';
import transmission from './transmission.js';
import deluge from './deluge.js';
import sabnzbd from './sabnzbd.js';
import nzbget from './nzbget.js';
import technitium from './technitium.js';
import wud from './wud.js';
import cup from './cup.js';
import lidarr from './lidarr.js';
import nut from './nut.js';
import apcupsd from './apcupsd.js';
import shelly from './shelly.js';
import overseerr from './overseerr.js';
import pihole from './pihole.js';
import portainer from './portainer.js';
import proxmox from './proxmox.js';
import qbittorrent from './qbittorrent.js';
import radarr from './radarr.js';
import sensors from './sensors.js';
import sonarr from './sonarr.js';
import tautulli from './tautulli.js';
import unraid from './unraid.js';
import weather from './weather.js';
import facts from './facts.js';
import gallery from './gallery.js';
import speedtestTracker from './speedtest-tracker.js';
import myspeed from './myspeed.js';
import nodeExporter from './node-exporter.js';
import glances from './glances.js';
import truenas from './truenas.js';
import synology from './synology.js';
import pbs from './pbs.js';
import prowlarr from './prowlarr.js';
import immich from './immich.js';
import miniflux from './miniflux.js';
import freshrss from './freshrss.js';
import api from './api.js';
import nextcloud from './nextcloud.js';
import paperless from './paperless.js';
import uptimekuma from './uptimekuma.js';
import gatus from './gatus.js';
import zabbix from './zabbix.js';
import ical from './ical.js';
import beszel from './beszel.js';
import navidrome from './navidrome.js';
import crowdsec from './crowdsec.js';
import scrutiny from './scrutiny.js';
import tailscale from './tailscale.js';
import headscale from './headscale.js';
import llm from './llm.js';
import bambulab from './bambulab.js';
import moonraker from './moonraker.js';
import octoprint from './octoprint.js';
import pikvm from './pikvm.js';
import jetkvm from './jetkvm.js';
import backrest from './backrest.js';
import kopia from './kopia.js';
import borgmatic from './borgmatic.js';
import duplicati from './duplicati.js';
import syncthing from './syncthing.js';
import minio from './minio.js';
import gitlab from './gitlab.js';
import github from './github.js';
import woodpecker from './woodpecker.js';
import n8n from './n8n.js';
import ollama from './ollama.js';
import incus from './incus.js';
import xcpng from './xcpng.js';
import pfsense from './pfsense.js';
import mikrotik from './mikrotik.js';
import wgeasy from './wgeasy.js';

/**
 * Enveloppe une fiche de source pour lire sa traduction anglaise (`sources.en.js`) quand `locale` est en anglais.
 * @param {import('./common.js').Source} raw
 * @returns {import('./common.js').Source}
 */
function localizeSource(raw) {
	const en = SOURCES_EN[raw.id];
	const fields = raw.fields.map((field) => {
		const fEn = en?.fields?.[field.key];
		/** @type {import('./common.js').SourceField} */
		const localized = {
			...field,
			get label() {
				if (language() !== 'en') return field.label;
				return fEn?.label ?? COMMON_LABELS_EN[field.label] ?? field.label;
			}
		};
		if (field.help !== undefined) {
			Object.defineProperty(localized, 'help', {
				enumerable: true,
				get() {
					if (language() !== 'en') return field.help;
					return fEn?.help ?? COMMON_HELP_EN[field.help ?? ''] ?? field.help;
				}
			});
		}
		if (field.choices !== undefined) {
			Object.defineProperty(localized, 'choices', {
				enumerable: true,
				get() {
					return language() === 'en' && fEn?.choices ? fEn.choices : field.choices;
				}
			});
		}
		return localized;
	});

	/** @type {Record<string, string>} */
	const docs = {};
	for (const key of Object.keys(raw.docs)) {
		Object.defineProperty(docs, key, {
			enumerable: true,
			get() {
				return language() === 'en' ? (en?.docs?.[key] ?? raw.docs[key]) : raw.docs[key];
			}
		});
	}

	/** @type {import('./common.js').Source} */
	const localized = {
		...raw,
		get name() {
			return language() === 'en' && en?.name ? en.name : raw.name;
		},
		get group() {
			return language() === 'en' ? (GROUPS_EN[raw.group] ?? raw.group) : raw.group;
		},
		get help() {
			return language() === 'en' && en?.help ? en.help : raw.help;
		},
		fields,
		docs
	};
	if (raw.machine !== undefined) {
		Object.defineProperty(localized, 'machine', {
			enumerable: true,
			get() {
				return language() === 'en' && en?.machine ? en.machine : raw.machine;
			}
		});
	}
	return localized;
}

/** @type {import('./common.js').Source[]} */
const RAW_SOURCES = [
	proxmox,
	unraid,
	nodeExporter,
	glances,
	truenas,
	synology,
	pbs,
	uptimekuma,
	gatus,
	zabbix,
	scrutiny,
	beszel,
	portainer,
	docker,
	wud,
	cup,
	sensors,
	sonarr,
	radarr,
	lidarr,
	overseerr,
	audiobookshelf,
	immich,
	nextcloud,
	paperless,
	prowlarr,
	tautulli,
	jellyfin,
	emby,
	silo,
	navidrome,
	plex,
	qbittorrent,
	transmission,
	deluge,
	sabnzbd,
	nzbget,
	cloudflare,
	tailscale,
	headscale,
	freebox,
	opnsense,
	unifi,
	openwrt,
	snmp,
	adguard,
	pihole,
	technitium,
	caddy,
	crowdsec,
	npm,
	traefik,
	nut,
	apcupsd,
	shelly,
	frigate,
	homeassistant,
	weather,
	facts,
	gallery,
	miniflux,
	freshrss,
	api,
	llm,
	ical,
	speedtestTracker,
	myspeed,
	bambulab,
	moonraker,
	octoprint,
	pikvm,
	jetkvm,
	backrest,
	kopia,
	borgmatic,
	duplicati,
	syncthing,
	minio,
	gitlab,
	github,
	woodpecker,
	n8n,
	ollama,
	incus,
	xcpng,
	pfsense,
	mikrotik,
	wgeasy
];

/** @type {import('./common.js').Source[]} */
export const SOURCES = RAW_SOURCES.map(localizeSource);

/** @param {string} id */
export const sourceById = (id) => SOURCES.find((source) => source.id === id);
