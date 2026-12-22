import {
  cliExecute,
  currentRound,
  getWorkshed,
  handlingChoice,
  hellsBellsDemonReplacement,
  isBanished,
  lastChoice,
  Location,
  Monster,
  runChoice,
} from "kolmafia";
import { have as have_ } from "../../lib.js";
import type { NumericModifier } from "../../modifierTypes.js";
import { get, getString } from "../../property.js";
import { $item, $monsters } from "../../template-string.js";
import { clamp, maxBy, sum } from "../../utils.js";

const choir = $item`Hell's Bell Choir`;
// Bell order, with the corresponding hellsbells command arguments.
const passiveCommands = {
  None: "none",
  "Muscle Experience": "muscle",
  "Mysticality Experience": "mysticality",
  "Moxie Experience": "moxie",
  Experience: "stats",
  "HP Regen Min": "hp",
  "MP Regen Min": "mp",
  "HP / MP Regen Min": "hpmp",
  "Meat Drop": "meat",
  "Familiar Experience": "familiar",
  "Damage Aura": "physical",
  "Hot Damage": "hot",
  "Cold Damage": "cold",
  "Spooky Damage": "spooky",
  "Stench Damage": "stench",
  "Sleaze Damage": "sleaze",
} as const satisfies Partial<Record<NumericModifier | "None", string>>;

export type Passive = keyof typeof passiveCommands;
export const passives = Object.freeze(
  Object.keys(passiveCommands) as Passive[],
);

/**
 * Choose the passive benefit granted by the first four bells.
 *
 * - Give a single passive to require that benefit.
 * - List acceptable passives in order of preference to use the first one that fits.
 * - Assign weights by passive name to prefer higher weights. Unlisted passives score zero.
 * - Pass a function to score each passive. Higher scores are better.
 */
export type PassivePreference =
  | Passive
  | readonly Passive[]
  | Partial<Record<Passive, number>>
  | ((passive: Passive) => number);

export const demons = Object.freeze([
  Monster.none,
  ...$monsters`knife-faced demon, vibrating demon, collector demon, boozehound demon, abdominous demon, overdressed demon, attentive demon`,
]);

type Bit = "0" | "1";
export type Configuration = `${Bit}${Bit}${Bit}${Bit}${Bit}${Bit}${Bit}`;

// KoL numbers the configurations from 0 to 127. The last three bells give
// the demon index, so each passive accounts for eight consecutive settings.
function parseBells(bells: string): number | null {
  return /^[01]{7}$/.test(bells) ? parseInt(bells, 2) : null;
}

function formatBells(bells: number): Configuration {
  return bells.toString(2).padStart(7, "0") as Configuration;
}

/**
 * @returns Whether Hell's Bell Choir is your current workshed
 */
export function installed(): boolean {
  return getWorkshed() === choir;
}

/**
 * @returns Whether you `have` Hell's Bell Choir or it's installed
 */
export function have(): boolean {
  return installed() || have_(choir);
}

function currentBells(): number | null {
  return installed() ? parseBells(getString("hellsBellChoirBells")) : null;
}

/**
 * @returns The seven bells from left to right, or null if the choir is unavailable or its setting is unknown.
 */
export function getConfiguration(): Configuration | null {
  const bells = currentBells();
  return bells === null ? null : formatBells(bells);
}

function outcomeFor(bells: number) {
  return {
    passive: passives[Math.floor(bells / demons.length)],
    demon: demons[bells % demons.length],
  };
}

function displacedMonster(location: Location, bells: number): Monster | null {
  if (bells % demons.length === 0) return null;
  const monster = hellsBellsDemonReplacement(location, formatBells(bells));
  return monster === Monster.none ? null : monster;
}

/**
 * Choose which encounters to trade for a fight with a demon.
 */
export type ReplacementTarget = {
  /**
   * The zone where you want to fight the demon.
   */
  location: Location;
  /**
   * A monster or list of monsters the demon can displace.
   * Defaults to all monsters in the zone.
   */
  replace?: Monster | readonly Monster[];
  /**
   * A required passive, an ordered list of acceptable passives, a set of
   * weights, or a scoring function for passives. By default, configurations
   * that change the fewest bells come first.
   */
  passives?: PassivePreference;
  /**
   * A scoring function for each eligible combination of passive and monster.
   * The highest score wins, with ties broken by passive preference.
   * By default, the first eligible pairing wins.
   */
  value?: (passive: Passive, replaced: Monster) => number;
  /**
   * Whether banished monsters are eligible. Defaults to `false`.
   */
  includeBanished?: boolean;
};

type ConfigurationRequest =
  | [bellsOrPassive: number | string]
  | [
      demon: Monster,
      passiveOrTarget?: PassivePreference | ReplacementTarget | undefined,
    ];

function preferredPassives(preference: PassivePreference): readonly Passive[] {
  if (typeof preference === "string") return [preference];
  if (typeof preference === "object" && "length" in preference)
    return preference;
  const score =
    typeof preference === "function"
      ? preference
      : (passive: Passive) => preference[passive] ?? 0;
  return passives
    .map((passive) => ({ passive, value: score(passive) }))
    .sort((a, b) => b.value - a.value)
    .map(({ passive }) => passive);
}

function bellsFor(passive: string, demonIndex: number): number | null {
  const index = passives.findIndex((name) => name === passive);
  return index < 0 ? null : index * demons.length + demonIndex;
}

function resolveConfiguration(
  request: [] | [Configuration | null] | ConfigurationRequest,
  current?: number,
): number | null {
  const [setting, preference] = request;
  if (setting === undefined) return currentBells();
  if (setting === null) return null;
  if (typeof setting === "number") {
    return Number.isInteger(setting) && setting >= 0 && setting < 128
      ? setting
      : null;
  }
  if (typeof setting === "string") {
    const bells = parseBells(setting);
    if (bells !== null) return bells;
  }

  const previous = current ?? currentBells() ?? 0;
  if (typeof setting === "string")
    return bellsFor(setting, previous % demons.length);

  const demonIndex = demons.indexOf(setting);
  if (demonIndex < 0) return null;
  if (typeof preference === "object" && "location" in preference) {
    if (setting === Monster.none) return null;
    return configurationForReplacement(preference, demonIndex, previous);
  }

  const passive =
    preference === undefined
      ? outcomeFor(previous).passive
      : preferredPassives(preference)[0];
  return bellsFor(passive, demonIndex);
}

const bellBits = [0, 1, 2, 3, 4, 5, 6];

function changedBells(bells: number, current: number): number {
  const difference = bells ^ current;
  return sum(bellBits, (bit) => (difference >> bit) & 1);
}

function eligibleMonster(
  bells: number,
  { location, replace, includeBanished }: ReplacementTarget,
): Monster | null {
  const monster = displacedMonster(location, bells);
  if (!monster) return null;
  const targets = replace instanceof Monster ? [replace] : replace;
  if (targets && !targets.includes(monster)) return null;
  if (!includeBanished && isBanished(monster)) return null;
  return monster;
}

function configurationForReplacement(
  target: ReplacementTarget,
  demonIndex: number,
  current: number,
): number | null {
  const { replace, value } = target;
  if (Array.isArray(replace) && replace.length === 0) return null;

  const choices =
    target.passives === undefined
      ? passives
      : preferredPassives(target.passives);
  const candidates = choices.flatMap((passive) => {
    const bells = bellsFor(passive, demonIndex);
    return bells === null ? [] : [{ passive, bells }];
  });
  if (target.passives === undefined) {
    candidates.sort(
      (a, b) => changedBells(a.bells, current) - changedBells(b.bells, current),
    );
  }

  if (!value)
    return (
      candidates.find(({ bells }) => eligibleMonster(bells, target))?.bells ??
      null
    );

  const matches = candidates.flatMap(({ passive, bells }) => {
    const monster = eligibleMonster(bells, target);
    return monster ? [{ bells, score: value(passive, monster) }] : [];
  });
  return matches.length ? maxBy(matches, "score").bells : null;
}

/**
 * @param bells The configuration to inspect.
 * @returns The passive benefit the choir grants and the demon it attracts.
 */
export function getOutcome(bells: Configuration): {
  passive: Passive;
  demon: Monster;
};
/**
 * @param request A setting accepted by chooseConfiguration. Defaults to the installed choir.
 * @returns The passive benefit and demon, or null if the configuration is unavailable.
 */
export function getOutcome(
  ...request: [] | [Configuration | null] | ConfigurationRequest
): { passive: Passive; demon: Monster } | null;
export function getOutcome(
  ...request: [] | [Configuration | null] | ConfigurationRequest
) {
  const bells = resolveConfiguration(request);
  return bells === null ? null : outcomeFor(bells);
}

/**
 * The choir can turn a regular encounter in a zone into a demon fight.
 * Choosing a fight with Map the Monsters or the Peridot of Peril bypasses the choir.
 * @param location The zone to check.
 * @param request A setting accepted by chooseConfiguration. Defaults to the installed choir.
 * @returns The monster the demon would displace, ignoring banishes, or null if none.
 */
export function getDisplacedMonster(
  location: Location,
  ...request: [] | [Configuration | null] | ConfigurationRequest
): Monster | null {
  const bells = resolveConfiguration(request);
  return bells === null ? null : displacedMonster(location, bells);
}

/**
 * @param bells Seven binary digits or an integer from 0 to 127.
 * @returns The bells in left-to-right order, or null for an invalid number.
 */
export function chooseConfiguration(
  bells: Configuration | number,
): Configuration | null;
/**
 * @param passive The passive to use with the current demon.
 * @returns The bells for that passive, with no demon if the current setting is unknown.
 */
export function chooseConfiguration(passive: Passive): Configuration;
/**
 * @param demon The demon to attract, or Monster.none to disable replacements.
 * @param preference A passive, a preference list, weights, or a scoring function.
 * Defaults to the current passive, or `"None"` if the current setting is unknown.
 * @returns The preferred configuration, or null if none fits.
 */
export function chooseConfiguration(
  demon: Monster,
  preference?: PassivePreference,
): Configuration | null;
/**
 * @param demon The demon to attract.
 * @param target Where to replace a monster and how to choose among eligible replacements.
 * @returns A matching configuration, or null if none fits.
 */
export function chooseConfiguration(
  demon: Monster,
  target: ReplacementTarget,
): Configuration | null;
/**
 * Choose a configuration without changing the workshed. Pass a complete
 * configuration or describe the outcome you want.
 * @param request Seven binary digits, an integer (0–127), a passive, or a demon
 * with optional passive preferences or a monster to replace. Use Monster.none for no demon.
 * @returns The requested configuration, or null if none fits.
 */
export function chooseConfiguration(
  ...request: ConfigurationRequest
): Configuration | null;
export function chooseConfiguration(
  ...request: ConfigurationRequest
): Configuration | null {
  const bells = resolveConfiguration(request);
  return bells === null ? null : formatBells(bells);
}

/**
 * @param bells Seven binary digits or an integer from 0 to 127.
 * @returns Whether the installed choir matches the requested setting.
 */
export function setConfiguration(bells: Configuration | number): boolean;
/**
 * @param passive The passive to use with the current demon.
 * @returns Whether the installed choir matches the requested setting.
 */
export function setConfiguration(passive: Passive): boolean;
/**
 * @param demon The demon to attract, or Monster.none to disable replacements.
 * @param preference A passive, a preference list, weights, or a scoring function.
 * Defaults to the current passive.
 * @returns Whether the installed choir matches the requested setting.
 */
export function setConfiguration(
  demon: Monster,
  preference?: PassivePreference,
): boolean;
/**
 * @param demon The demon to attract.
 * @param target Where to replace a monster and how to choose among eligible replacements.
 * @returns Whether the installed choir matches the requested setting.
 */
export function setConfiguration(
  demon: Monster,
  target: ReplacementTarget,
): boolean;
/**
 * @param request Any setting accepted by chooseConfiguration.
 * @returns Whether the installed choir matches the requested setting.
 */
export function setConfiguration(...request: ConfigurationRequest): boolean;
export function setConfiguration(...request: ConfigurationRequest): boolean {
  const current = currentBells();
  if (current === null) return false;
  const bells = resolveConfiguration(request, current);
  if (bells === null) return false;
  if (current === bells) return true;
  if (currentRound() > 0 || (handlingChoice() && lastChoice() !== 1643))
    return false;

  const { passive, demon } = outcomeFor(bells);
  const demonArg =
    demon === Monster.none ? "none" : demon.name.replace(/ demon$/, "");
  try {
    if (!cliExecute(`hellsbells ${passiveCommands[passive]} ${demonArg}`))
      return false;
  } finally {
    if (handlingChoice() && lastChoice() === 1643) runChoice(2);
  }
  return currentBells() === bells;
}

/**
 * @returns How many more choir demons you can defeat before the bells stop attracting them today.
 */
export function demonsRemaining(): number {
  return clamp(66 - get("_hellsBellChoirDemonsDefeated"), 0, 66);
}

/**
 * @returns How many more vibrating demons you can defeat for free today.
 */
export function freeFightsRemaining(): number {
  return clamp(7 - get("_vibratingDemonsDefeated"), 0, 7);
}
