/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'remote',
	title: 'Accès distant',
	category: 'network',
	family: 'probe',
	description:
		'les appareils du réseau Tailscale ou Headscale, en ligne ou non, et leurs clés qui expirent',
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
