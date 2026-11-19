import { error } from '@sveltejs/kit';
import { fetchMockWidgets } from '#lib/providers/mock.js';
import { WIDGET_TYPES } from '#lib/widgets/types.js';

/** Le banc d'essai des tailles de cartes : en développement seulement, sur les données de démo. */
export function load() {
	if (!import.meta.env.DEV) error(404, 'Introuvable');
	return { widgets: fetchMockWidgets([...WIDGET_TYPES]) };
}
