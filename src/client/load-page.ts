/** A full load, not a client-side one, so nothing fetched by the last account survives. */
export const loadPage = (path: "/" | "/review" | "/requests") => window.location.assign(path);
