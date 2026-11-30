const emma = {
  id: "emma-collins",
  name: "Emma Collins",
  photo: "/assets/images/authors/emma-collins.jpg",
  facebook: "https://www.facebook.com/640702682468839",
  instagram: "https://www.instagram.com/emmacollinswellness",
  instagramHandle: "emmacollinswellness",
  bio: "Emma Collins writes practical kitchen and cleaning guides for Daily Insight Desk. Her pieces start with the chore itself and mention a product only when it fits the job.",
};

const nate = {
  id: "nate-brooks",
  name: "Nate Brooks",
  photo: "/assets/images/authors/nate-brooks.jpg",
  facebook: "https://www.facebook.com/1380403155166888",
  instagram: "https://www.instagram.com/natebrookswrites",
  instagramHandle: "natebrookswrites",
  bio: "Nate Brooks writes practical outdoor and tool guides for Daily Insight Desk. His pieces focus on yard work, storage, and the jobs around the house, with clear steps rather than a pile of products.",
};

export const silos = {
  kitchen: "emma-collins",
  cleaning: "emma-collins",
  outdoor: "nate-brooks",
  tools: "nate-brooks",
};

export const byId = {
  "emma-collins": emma,
  "nate-brooks": nate,
};

export const all = [emma, nate];

export function assignAuthor(silo, slug = "") {
  if (silos[silo]) return silos[silo];
  const total = [...String(slug)].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return total % 2 === 0 ? "emma-collins" : "nate-brooks";
}

export default { byId, all, silos, assignAuthor };
