/**
 * Les sources que Preemdesk sait lire : une fiche par service (voir common.js). Tout ce qui les liste
 * (catalogue des réglages, schéma du YAML, tests de connexion, gravités, descriptions des clés) se
 * déduit d'ici. L'ordre est celui du catalogue.
 */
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
import frigate from './frigate.js';
import homeassistant from './homeassistant.js';
import jellyfin from './jellyfin.js';
import emby from './emby.js';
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
import ical from './ical.js';
import beszel from './beszel.js';
import navidrome from './navidrome.js';
import crowdsec from './crowdsec.js';
import scrutiny from './scrutiny.js';
import tailscale from './tailscale.js';
import headscale from './headscale.js';
import llm from './llm.js';

/** @type {import('./common.js').Source[]} */
export const SOURCES = [
	proxmox,
	unraid,
	nodeExporter,
	glances,
	truenas,
	synology,
	pbs,
	uptimekuma,
	gatus,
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
	adguard,
	pihole,
	technitium,
	caddy,
	crowdsec,
	npm,
	traefik,
	nut,
	apcupsd,
	frigate,
	homeassistant,
	weather,
	miniflux,
	freshrss,
	api,
	llm,
	ical,
	speedtestTracker,
	myspeed
];

/** @param {string} id */
export const sourceById = (id) => SOURCES.find((source) => source.id === id);
