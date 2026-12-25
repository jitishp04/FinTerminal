import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readdir, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Holding } from "./portfolio";
import { writePortfolio } from "./portfolioFile";
import { writeWatchlist } from "./watchlistFile";

/** A remote and a clone of it, made once and copied for each test, as git is slow to start on Windows. */
let made: string;
let root: string;
let remote: string;
let data: string;
let sendBriefList: () => Promise<void>;

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
/** The remote's commits, newest first, and what its newest holds. */
const commits = () => git(remote, "rev-list", "--all").split("\n").filter(Boolean);
const sent = (file = "symbols.txt") => git(remote, "show", `${commits()[0]}:${file}`);
const own = (...holdings: Holding[]) => writePortfolio({ base: "SEK", holdings, cash: [{ currency: "SEK", amount: 1234 }] });

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

beforeAll(async () => {
  made = await mkdtemp(join(tmpdir(), "finterminal-list-"));
  git(made, "init", "--quiet", "--bare", "--template=", "remote.git");
  git(made, "clone", "--quiet", "--template=", "remote.git", "data/brief-list");
  // From the clone, so that a copy pushes to the remote copied with it.
  git(join(made, "data", "brief-list"), "remote", "set-url", "origin", "../../remote.git");
});

afterAll(() => rm(made, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "finterminal-list-"));
  [remote, data] = [join(root, "remote.git"), join(root, "data")];
  await cp(made, root, { recursive: true });
  vi.stubEnv("FINTERMINAL_DATA", data);
  // As after a restart: it remembers what it last sent.
  vi.resetModules();
  ({ sendBriefList } = await import("./briefList"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe("the list the cloud's brief reads", () => {
  it("is the names of what you own, and nothing more", async () => {
    await own(
      { symbol: "KO", shares: 98765, cost: 60.5, paid: { currency: "SEK", cost: 550 }, target: 0.25 },
      { symbol: "VOLV-B.ST", shares: 2.5, isin: "SE0000115446" },
      { symbol: "MYFUND", shares: 1, own: { price: 100, currency: "SEK", date: "2026-12-01" } },
    );
    await writeWatchlist(["NKE", "KO"]);
    await sendBriefList();
    expect(sent()).toBe("KO\nVOLV-B.ST\n");
    expect(git(remote, "ls-tree", "-r", "--name-only", commits()[0])).toBe("symbols.txt\n");
  });

  it("is sent again when a name changes, not when an amount does", async () => {
    await own({ symbol: "KO", shares: 1 }, { symbol: "NKE", shares: 1 });
    await Promise.all([sendBriefList(), sendBriefList()]);
    await own({ symbol: "KO", shares: 7 }, { symbol: "NKE", shares: 1 });
    await sendBriefList();
    expect(commits()).toHaveLength(1);

    await own({ symbol: "KO", shares: 7 });
    await sendBriefList();
    expect(commits()).toHaveLength(2);
    expect(sent()).toBe("KO\n");
  });

  it("is tried again after a push that failed", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await own({ symbol: "KO", shares: 1 });
    await rename(remote, `${remote}.away`);
    await sendBriefList();
    expect(log).toHaveBeenCalledOnce();

    await rename(`${remote}.away`, remote);
    await sendBriefList();
    expect(sent()).toBe("KO\n");
    expect(log).toHaveBeenCalledOnce();
  });

  it("isn't written unless the data folder has the clone", async () => {
    await rm(join(data, "brief-list"), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    await own({ symbol: "KO", shares: 1 });
    await sendBriefList();
    expect(await readdir(data)).toEqual(["portfolio"]);
    expect(commits()).toEqual([]);
  });
});
