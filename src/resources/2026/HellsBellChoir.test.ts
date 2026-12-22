import {
  availableAmount,
  cliExecute,
  currentRound,
  getWorkshed,
  handlingChoice,
  hellsBellsDemonReplacement,
  isBanished,
  lastChoice,
  Monster,
  runChoice,
  setProperty,
} from "kolmafia";
import { beforeEach, expect, it, vi } from "vitest";
import { $item, $location, $monster } from "../../template-string.js";
import * as choir from "./HellsBellChoir.js";

const pref = "hellsBellChoirBells";
const vibrating = $monster`vibrating demon`;
const target = {
  location: $location`The Fungus Plains`,
  replace: $monster`Goomba`,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getWorkshed).mockReturnValue($item`Hell's Bell Choir`);
  vi.mocked(availableAmount).mockReturnValue(0);
  vi.mocked(handlingChoice).mockReturnValue(false);
  vi.mocked(isBanished).mockReturnValue(false);
  vi.mocked(hellsBellsDemonReplacement)
    .mockReset()
    .mockReturnValue(Monster.none);
  vi.mocked(currentRound).mockReturnValue(0);
  vi.mocked(runChoice).mockReset();
  vi.mocked(cliExecute).mockReset();
  setProperty(pref, "1000111");
});

it("recognizes an installed choir and a spare choir", () => {
  expect(choir.installed()).toBe(true);
  expect(choir.have()).toBe(true);
  vi.mocked(getWorkshed).mockReturnValue($item.none);
  expect(choir.installed()).toBe(false);
  expect(choir.have()).toBe(false);
  vi.mocked(availableAmount).mockReturnValue(1);
  expect(choir.have()).toBe(true);
  expect(choir.getConfiguration()).toBeNull();
  expect(choir.setConfiguration(1)).toBe(false);
});

it("round trips every setting between decimal, binary, and demon/passive pairs", () => {
  for (let i = 0; i < 128; i++) {
    const bells = choir.chooseConfiguration(i)!;
    expect(bells).toBe(i.toString(2).padStart(7, "0"));
    expect(choir.chooseConfiguration(bells)).toBe(bells);
    const { passive, demon } = choir.getOutcome(bells);
    expect(choir.getOutcome(i)).toEqual({ passive, demon });
    expect(choir.getOutcome(demon, passive)).toEqual({ passive, demon });
    expect(choir.chooseConfiguration(demon, passive)).toBe(bells);
  }
});

it("reads leading zeroes and changes only the requested part", () => {
  setProperty(pref, "0001010");
  expect(choir.getConfiguration()).toBe("0001010");
  expect(choir.getOutcome()).toEqual({
    passive: "Muscle Experience",
    demon: vibrating,
  });
  expect(choir.getOutcome(0)).toEqual({ passive: "None", demon: Monster.none });
  expect(choir.chooseConfiguration("Meat Drop")).toBe("1000010");
  expect(choir.chooseConfiguration(Monster.none)).toBe("0001000");
  setProperty(pref, "1010");
  expect(choir.getConfiguration()).toBeNull();
});

it("leaves the choir alone when the current setting is unknown", () => {
  setProperty(pref, "");
  expect(choir.getConfiguration()).toBeNull();
  expect(choir.setConfiguration(vibrating)).toBe(false);
  expect(cliExecute).not.toHaveBeenCalled();
});

it("finds the closest replacement or follows the caller's passive order", () => {
  // KoLmafia's Fungus Plains fixtures put Goomba at indices 2, 7, and 12.
  vi.mocked(hellsBellsDemonReplacement).mockImplementation((location, bells) =>
    location === target.location &&
    [2, 7, 12].includes(Math.floor(parseInt(bells!, 2) / 8))
      ? target.replace
      : Monster.none,
  );
  expect(choir.chooseConfiguration(vibrating, target)).toBe("1100010");
  expect(
    choir.chooseConfiguration(vibrating, {
      ...target,
      passives: ["Meat Drop", "HP / MP Regen Min", "Cold Damage"],
    }),
  ).toBe("0111010");
  expect(
    choir.chooseConfiguration(vibrating, {
      ...target,
      passives: ["Meat Drop"],
    }),
  ).toBeNull();
  expect(choir.chooseConfiguration(Monster.none, target)).toBeNull();
  expect(cliExecute).not.toHaveBeenCalled();
});

it("selects the highest-valued eligible passive", () => {
  const value = (passive: choir.Passive) => {
    if (passive === "Familiar Experience") return 10;
    if (passive === "Mysticality Experience") return 5;
    return 0;
  };
  expect(choir.chooseConfiguration(vibrating, value)).toBe("1001010");
  vi.mocked(hellsBellsDemonReplacement).mockImplementation(
    (_location, bells) =>
      bells === "0010010" || bells === "1000010"
        ? target.replace
        : Monster.none,
  );
  expect(
    choir.chooseConfiguration(vibrating, { ...target, passives: value }),
  ).toBe("0010010");
  expect(
    choir.chooseConfiguration(vibrating, {
      ...target,
      passives: "Familiar Experience",
    }),
  ).toBeNull();
  expect(choir.chooseConfiguration(vibrating, [])).toBeNull();
});

it("uses passive weights for the demon and for a replacement target", () => {
  const weights = { "Meat Drop": 10, "Familiar Experience": 5, None: -1 };
  expect(choir.chooseConfiguration(vibrating, weights)).toBe("1000010");
  vi.mocked(hellsBellsDemonReplacement).mockImplementation(
    (_location, bells) =>
      bells === "0000010" || bells === "1001010" || bells === "1010010"
        ? target.replace
        : Monster.none,
  );
  expect(
    choir.chooseConfiguration(vibrating, { ...target, passives: weights }),
  ).toBe("1001010");
  expect(
    choir.chooseConfiguration(vibrating, {
      ...target,
      passives: { None: -2, "Damage Aura": -1 },
    }),
  ).toBe("1001010");
});

it("identifies the monster a demon would displace with the current or hypothetical bells", () => {
  expect(choir.getDisplacedMonster(target.location, "1000000")).toBeNull();
  expect(choir.getDisplacedMonster(target.location, 64)).toBeNull();
  expect(choir.getDisplacedMonster(target.location, null)).toBeNull();
  expect(choir.getDisplacedMonster(target.location, Monster.none)).toBeNull();
  expect(hellsBellsDemonReplacement).not.toHaveBeenCalled();
  expect(choir.getDisplacedMonster(target.location)).toBeNull();
  expect(hellsBellsDemonReplacement).toHaveBeenCalledWith(
    target.location,
    "1000111",
  );
  vi.mocked(getWorkshed).mockReturnValue($item.none);
  vi.mocked(hellsBellsDemonReplacement).mockReturnValue(target.replace);
  expect(choir.getDisplacedMonster(target.location)).toBeNull();
  expect(choir.getDisplacedMonster(target.location, 18)).toBe(target.replace);
  expect(
    choir.getDisplacedMonster(
      target.location,
      vibrating,
      "Mysticality Experience",
    ),
  ).toBe(target.replace);
  expect(choir.getDisplacedMonster(target.location, "0010010")).toBe(
    target.replace,
  );
});

it("ranks the acceptable goats by passive and skips banished replacements", () => {
  const drunk = $monster`drunk goat`;
  const sabre = $monster`sabre-toothed goat`;
  const collector = $monster`collector demon`;
  const goats = {
    location: $location`The Goatlet`,
    replace: [drunk, sabre],
    passives: { "Familiar Experience": 10, "Meat Drop": 5 },
  };
  vi.mocked(hellsBellsDemonReplacement).mockImplementation(
    (_location, bells) =>
      [sabre, $monster`dairy goat`, drunk][
        Math.floor(parseInt(bells!, 2) / 8) % 3
      ],
  );
  expect(choir.chooseConfiguration(collector, goats)).toBe("1001011");
  expect(hellsBellsDemonReplacement).toHaveBeenCalledOnce();

  vi.mocked(isBanished).mockImplementation((monster) => monster === sabre);
  expect(choir.chooseConfiguration(collector, goats)).toBe("1000011");
  expect(
    choir.chooseConfiguration(collector, { ...goats, includeBanished: true }),
  ).toBe("1001011");
  expect(
    choir.chooseConfiguration(collector, { ...goats, replace: [] }),
  ).toBeNull();
});

it("scores eligible passive and monster pairs together and breaks ties by preference", () => {
  const beetle = $monster`Buzzy Beetle`;
  vi.mocked(hellsBellsDemonReplacement).mockImplementation(
    (_location, bells) => (bells === "0010010" ? target.replace : beetle),
  );
  const choice = {
    location: target.location,
    passives: ["Meat Drop", "Familiar Experience", "Mysticality Experience"],
  } as const;
  expect(
    choir.chooseConfiguration(vibrating, {
      ...choice,
      value: (passive, monster) =>
        (monster === target.replace ? 5 : 0) +
        (passive === "Familiar Experience" ? 10 : 0),
    }),
  ).toBe("1001010");
  expect(
    choir.chooseConfiguration(vibrating, {
      ...choice,
      value: (_passive, monster) => (monster === target.replace ? 5 : 0),
    }),
  ).toBe("0010010");
  expect(
    choir.chooseConfiguration(vibrating, { ...choice, value: () => -1 }),
  ).toBe("1000010");
  vi.mocked(isBanished).mockReturnValue(true);
  expect(choir.setConfiguration(vibrating, { ...choice, value: () => 1 })).toBe(
    false,
  );
  expect(cliExecute).not.toHaveBeenCalled();
});

it("rejects malformed settings and unsupported monsters before submitting", () => {
  for (const invalid of [-1, 128, NaN, 6.5, "110", "10000000", "000000x"]) {
    expect(choir.getOutcome(invalid)).toBeNull();
    expect(choir.getDisplacedMonster(target.location, invalid)).toBeNull();
    expect(choir.setConfiguration(invalid)).toBe(false);
  }
  expect(choir.setConfiguration(target.replace)).toBe(false);
  expect(choir.setConfiguration("1000111")).toBe(true);
  expect(cliExecute).not.toHaveBeenCalled();
});

it("passes the passive and demon names to Mafia for every setting", () => {
  const passiveArgs = [
    "none",
    "muscle",
    "mysticality",
    "moxie",
    "stats",
    "hp",
    "mp",
    "hpmp",
    "meat",
    "familiar",
    "physical",
    "hot",
    "cold",
    "spooky",
    "stench",
    "sleaze",
  ];
  const demonArgs = [
    "none",
    "knife-faced",
    "vibrating",
    "collector",
    "boozehound",
    "abdominous",
    "overdressed",
    "attentive",
  ];
  for (let i = 0; i < 128; i++) {
    const bells = i.toString(2).padStart(7, "0");
    setProperty(pref, i === 0 ? "1111111" : "0000000");
    vi.mocked(cliExecute).mockImplementationOnce(() => {
      setProperty(pref, bells);
      return true;
    });
    expect(choir.setConfiguration(i)).toBe(true);
    expect(cliExecute).toHaveBeenLastCalledWith(
      `hellsbells ${passiveArgs[i >> 3]} ${demonArgs[i % 8]}`,
    );
  }
});

it("checks the tracked bells after a successful CLI command", () => {
  vi.mocked(cliExecute).mockReturnValue(true);
  expect(choir.setConfiguration(vibrating, "Muscle Experience")).toBe(false);
  expect(cliExecute).toHaveBeenCalledWith("hellsbells muscle vibrating");
});

it("can silence an open choir and leaves other choices alone", () => {
  vi.mocked(handlingChoice).mockReturnValue(true);
  vi.mocked(lastChoice).mockReturnValue(1234);
  expect(choir.setConfiguration(0)).toBe(false);
  expect(cliExecute).not.toHaveBeenCalled();
  vi.mocked(lastChoice).mockReturnValue(1643);
  vi.mocked(cliExecute).mockImplementation(() => {
    setProperty(pref, "0000000");
    return true;
  });
  expect(choir.setConfiguration(0)).toBe(true);
  expect(cliExecute).toHaveBeenCalledWith("hellsbells none none");
  expect(runChoice).toHaveBeenCalledWith(2);
});

it("counts remaining daily demons and free fights separately", () => {
  setProperty("_hellsBellChoirDemonsDefeated", "65");
  setProperty("_vibratingDemonsDefeated", "8");
  expect(choir.demonsRemaining()).toBe(1);
  expect(choir.freeFightsRemaining()).toBe(0);
});
