export const home = (lang) => lang === 'es' ? '' : 'en/';
export const detail = (lang, id) => home(lang) + (lang === 'es' ? 'plazos/' : 'deadlines/') + id + '/';
