import {
  chatMacro,
  currentRound,
  getWorkshed,
  handlingChoice,
  lastChoice,
  runChoice,
  visitUrl,
} from "kolmafia";
import { get, getString } from "../../property.js";
import { $item } from "../../template-string.js";

const choirChoice = 1643;
const inChoir = () => handlingChoice() && lastChoice() === choirChoice;
const validBells = (bells: string) => /^[01]{7}$/.test(bells);
let inspected = false;

/** @returns Whether Hell's Bell Choir is installed in the workshed. */
export function installed(): boolean {
  return getWorkshed() === $item`Hell's Bell Choir`;
}

function visitChoir(): boolean {
  if (currentRound() > 0 || (handlingChoice() && !inChoir())) return false;
  visitUrl("campground.php?action=workshed");
  return inChoir();
}

/**
 * Read the seven bells from left to right, with 1 indicating a ringing bell.
 * The first read visits the workshed. Subsequent reads use KoLmafia's tracked configuration.
 * @param refresh Visit the workshed again to refresh KoLmafia's preference.
 * @returns The seven-bit configuration, or null if it is unavailable.
 */
export function getConfiguration(refresh = false): string | null {
  if (!installed()) {
    inspected = false;
    return null;
  }
  if (refresh || !inspected) {
    if (!visitChoir()) return null;
    runChoice(2);
    inspected = true;
  }
  const bells = getString("hellsBellChoirBells");
  return validBells(bells) ? bells : null;
}

/**
 * Configure the bells using KoL's chat command or the workshed choice.
 * @param bells Seven binary digits in left-to-right bell order.
 * @returns Whether the requested bells are ringing.
 */
export function setConfiguration(bells: string): boolean {
  if (!validBells(bells)) return false;
  const current = getConfiguration();
  if (current === null) return false;
  if (current === bells) return true;
  if (get("kingLiberated")) {
    chatMacro(`/hellsbells ${bells}`);
    if (getString("hellsBellChoirBells") === bells) return true;
  }

  if (!visitChoir()) return false;
  try {
    runChoice(1, `bells=${parseInt(bells, 2)}`);
    // The in-run cooldown can reject a change. Read back the actual setting.
    return getConfiguration(true) === bells;
  } finally {
    if (inChoir()) runChoice(2);
  }
}
