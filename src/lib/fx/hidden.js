/**
 * Une carte que personne ne voit : sans taille, ou sur un desk caché, qui garde pourtant la sienne
 * (`content-visibility`). Ses minuteries n'ont rien à faire avancer.
 * @param {Element | null | undefined} element
 */
export const isHidden = (element) =>
	!element?.clientWidth || element.closest('.desk.off, .asleep') !== null;
