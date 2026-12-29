export const MIN_PASSWORD = 8;
/** The same rule as Backend/admin/api/api.py checks. */
export const passwordOk = (p) => p.length >= MIN_PASSWORD && p.trim() === p;
