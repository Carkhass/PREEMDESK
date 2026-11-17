// Les types que SvelteKit attend de l'application (le reste du projet est en JavaScript + JSDoc).
declare global {
	namespace App {
		interface Locals {
			/** D'où vient la visite : le réseau local, ou l'extérieur (voir src/lib/zones.js). */
			zone: 'lan' | 'outside';
			/** L'adresse du visiteur, en clé : le frein des mots de passe compte par elle. */
			visitor: string;
			/** Comment la zone a été jugée : affichée par la page de réglages, de l'extérieur aussi. */
			visit: ReturnType<typeof import('./lib/zones.server.js').visitZone>;
			/** L'accès à la page : identifié ou non, et par quel moyen (voir src/lib/auth/page-auth.js). */
			auth: import('./lib/auth/page-auth.js').PageAuth;
		}
	}
}

export {};
