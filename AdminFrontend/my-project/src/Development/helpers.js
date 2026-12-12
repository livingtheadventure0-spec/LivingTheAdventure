export const WEBSITE = "https://www.livingtheadventure.in";

/** The list with one row moved to another place. */
export const moved = (list, from, to) => {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
};
