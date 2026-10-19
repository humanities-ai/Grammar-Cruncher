import * as ActionTypes from "../actions/types";

import getReducer from "./HTTP-requests/getReducer";
import MainContainerReducer from "./components/MainContainerReducer";
import combinedWordsReducer from "./components/combinedWordsReducer";
import dictionaryReducer from "./components/dictionaryReducer";
import dropContainerReducer from "./components/dropContainerReducer";
import genericToggleReducer from "./components/genericToggleReducer";
import menuBTNReducer from "./components/menuBTNReducer";
import searchFilterReducer from "./components/searchFilterReducer";
import tabListReducer from "./components/tabListReducer";
import trayReducer from "./components/trayReducer";
import assignmentReducer from "./pages/assignmentReducer";
import routeReducer from "./routes/routeReducer";

import fontAwesomeIcons from "../utils/fontAwesomeIcons";
import accessibilityPlugin from "../components/DragAndDrop/accessibilityPlugin";

// Characterization tests for the student app's anonymous default exports.
// They pin today's behaviour so that giving each export a name (the
// student-ci-build-lint spec) can be shown to change nothing at runtime.

// uuid@14 ships ESM only, and CRA 5's jest config does not transform
// node_modules, so importing it raises "Unexpected token 'export'".
// searchFilterReducer calls uuid() while building its initial state, and
// src/store (imported by accessibilityPlugin) pulls that reducer in. A
// deterministic stand-in keeps those modules loadable; uuid only feeds ids
// into handled branches and the initial state, never the default branch.
jest.mock("uuid", () => {
  let n = 0;
  return { v4: () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}` };
});

// mulberry32: a tiny seeded PRNG, so every run generates the same cases and a
// failure can be replayed from the seed in the test name.
const SEED = 0x5eed2026;
const mulberry32 = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const KNOWN_TYPES = new Set(
  Object.values(ActionTypes).flatMap((group) => Object.values(group))
);

const CASES = 300;
const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_/@-. ";
const KNOWN_LIST = [...KNOWN_TYPES];

const makeGen = (rand) => {
  const int = (n) => Math.floor(rand() * n);
  const pick = (arr) => arr[int(arr.length)];
  const str = (max) => Array.from({ length: int(max) }, () => pick(CHARS)).join("");

  // Mostly random strings, plus near misses of real types (case changes,
  // prefixes, suffixes) that a strict switch must still treat as unknown.
  const actionType = () => {
    for (;;) {
      const known = pick(KNOWN_LIST);
      const candidate = [
        () => str(24),
        () => known.toLowerCase(),
        () => `${known}_${str(4)}`,
        () => `@@test/${known}`,
        () => ` ${known}`,
      ][int(5)]();
      if (!KNOWN_TYPES.has(candidate)) return candidate;
    }
  };

  const value = (depth) => {
    switch (int(depth > 2 ? 5 : 7)) {
      case 0: return int(1000) - 500;
      case 1: return str(10);
      case 2: return rand() < 0.5;
      case 3: return null;
      case 4: return [];
      case 5: return Array.from({ length: int(4) }, () => value(depth + 1));
      default: return state(depth + 1);
    }
  };

  const state = (depth = 0) => {
    const obj = {};
    const keys = int(6);
    for (let i = 0; i < keys; i++) obj[str(8) || `k${i}`] = value(depth);
    return obj;
  };

  return { actionType, state };
};

const reducers = {
  getReducer,
  MainContainerReducer,
  combinedWordsReducer,
  dictionaryReducer,
  dropContainerReducer,
  genericToggleReducer,
  menuBTNReducer,
  searchFilterReducer,
  tabListReducer,
  trayReducer,
  assignmentReducer,
  routeReducer,
};

describe(`reducer default exports (seed 0x${SEED.toString(16)}, ${CASES} cases each)`, () => {
  it("covers all 12 reducers, and each default export is a reducer function", () => {
    expect(Object.keys(reducers)).toHaveLength(12);
    Object.values(reducers).forEach((reducer) => expect(typeof reducer).toBe("function"));
  });

  describe.each(Object.entries(reducers))("%s", (name, reducer) => {
    it("returns the same state reference for any action type it does not handle", () => {
      const gen = makeGen(mulberry32(SEED));
      for (let i = 0; i < CASES; i++) {
        const state = gen.state();
        const type = gen.actionType();
        expect(KNOWN_TYPES.has(type)).toBe(false);
        expect(reducer(state, { type })).toBe(state);
      }
    });

    it("returns its initial state, the same object every time, when state is undefined", () => {
      const initial = reducer(undefined, { type: "@@INIT" });
      expect(initial).toBeDefined();
      expect(initial).not.toBeNull();
      expect(typeof initial).toBe("object");

      const gen = makeGen(mulberry32(SEED));
      for (let i = 0; i < CASES; i++) {
        const type = gen.actionType();
        expect(reducer(undefined, { type })).toBe(initial);
      }
    });
  });
});

describe("fontAwesomeIcons default export", () => {
  // The order `library.add(...fontAwesomeIcons)` in src/index.js sees today.
  // Note it is not the import order: faCog, faFileExport and faCheckCircle sit
  // elsewhere in the import list.
  const PINNED_ICON_NAMES = [
    "arrow-down",
    "arrow-right",
    "arrow-left",
    "arrow-up",
    "bars",
    "book",
    "chalkboard-teacher",
    "check",
    "check-circle",
    "chevron-down",
    "chevron-left",
    "chevron-right",
    "chevron-up",
    "clipboard-list",
    "clipboard",
    "cog",
    "edit",
    "exclamation-triangle",
    "file-export",
    "eye",
    "graduation-cap",
    "grip-vertical",
    "home",
    "inbox",
    "info-circle",
    "pencil-alt",
    "plus",
    "search",
    "sign-out-alt",
    "sitemap",
    "sliders-h",
    "sort",
    "sort-down",
    "sort-up",
    "times",
    "times-circle",
    "trash-alt",
    "users",
  ];

  it("is an array of 38 icon definitions", () => {
    expect(Array.isArray(fontAwesomeIcons)).toBe(true);
    expect(fontAwesomeIcons).toHaveLength(38);
    fontAwesomeIcons.forEach((icon) => {
      expect(icon.prefix).toBe("fas");
      expect(Array.isArray(icon.icon)).toBe(true);
    });
  });

  it("lists the icons in the pinned order", () => {
    expect(fontAwesomeIcons.map((icon) => icon.iconName)).toEqual(PINNED_ICON_NAMES);
  });
});

describe("accessibilityPlugin default export", () => {
  // Signature is (grid, container, unmount = false); a parameter with a
  // default stops Function.length, so it reads 2.
  it("is a function of length 2", () => {
    expect(typeof accessibilityPlugin).toBe("function");
    expect(accessibilityPlugin).toHaveLength(2);
  });
});
