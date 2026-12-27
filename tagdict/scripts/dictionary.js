/* The dictionaries there are, and reading one. Each is one file of the same shape (store.js):
 *
 *   own              the one the person made, `definitions.json` in the plugin's own folder (api.folder, fs:own);
 *   <plugin>.<name>  one another plugin brings: an entry of the point tagdict.dictionaries, whose `data` names the file.
 *
 * `auto` is the person's own where there is one, else the first that was brought. It is what the service tagdict:read answers
 * from, so what other plugins and a tag's badge go by; a window may look in another (its property `dictionary`). */
export const FILE = "definitions.json";
export const POINT = "tagdict.dictionaries";
export const AUTO = "auto";
export const OWN = "own";
// Where the person puts it, from the data folder.
const PATH = `plugins/tagdict/${FILE}`;

const ownOne = async (api) => {
  const file = (await api.folder.names()).find((one) => one.name === FILE);
  // (`stamp`: made again, it is another -- its vectors are then made again.)
  return file ? { id: OWN, stamp: `${file.size}:${file.modified}`, bytes: file.size } : null;
};
const broughtOnes = async (api) => (await api.data.contributed(POINT)).map((one) => ({ id: one.id, stamp: one.digest, bytes: one.size }));

/** Whether another plugin brings any. */
export const someBrought = async (api) => (await broughtOnes(api)).length > 0;

/** The dictionary called that: { id, stamp, bytes }, or null where it is not here -- no other is taken in its place. */
export async function which(api, asked = AUTO) {
  if (asked === OWN) return ownOne(api);
  const brought = asked === AUTO ? null : await broughtOnes(api);
  if (brought) return brought.find((one) => one.id === asked) || null;
  return (await ownOne(api)) || (await broughtOnes(api))[0] || null;
}

/** What is in one: its file, read whole. */
export async function contentOf(one, { api, t = (key) => key }) {
  const text = !one ? null : one.id === OWN ? await api.folder.text(FILE) : await api.data.contributedText(POINT, one.id);
  if (text === null) throw new Error(t("tagdict.status.noDictionary"));
  return JSON.parse(text);
}

// What the permission tagdict:read gives.
export async function status({ api }) {
  const one = await which(api);
  return one ? { present: true, path: PATH, bytes: one.bytes } : { present: false, path: PATH };
}
export const data = async ({ api, t }) => contentOf(await which(api), { api, t });

// What store.js reads a dictionary by, for the plugin's own scripts: straight from its file.
export const reader = (api, asked = AUTO) => ({ tagdict: {
  status: async () => ({ present: Boolean(await which(api, asked)), path: PATH }),
  data: async () => contentOf(await which(api, asked), { api }),
} });
