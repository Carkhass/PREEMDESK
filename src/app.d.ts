// Les types que SvelteKit attend de l'application (le reste du projet est en JavaScript + JSDoc).
declare global {
	namespace App {
		interface Locals {
			/** D'où vient la visite : le réseau local, ou l'extérieur (voir src/lib/zones.js). */
			zone: 'lan' | 'outside';
		}
	}
}

export {};
