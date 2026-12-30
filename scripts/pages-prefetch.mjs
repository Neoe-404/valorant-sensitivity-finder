import { copyFile, glob } from "node:fs/promises";
import { constants } from "node:fs";
import { join, sep } from "node:path";

// Some static exports nest page segments on disk even though the router
// prefetches a dot-separated URL. Keep native exports intact on other hosts.
if (process.env.GITHUB_PAGES === "true") {
  for await (const file of glob("**/__next.*/__PAGE__.txt", { cwd: "out" })) {
    const alias = file.replace(sep + "__PAGE__.txt", ".__PAGE__.txt");
    try {
      await copyFile(join("out", file), join("out", alias), constants.COPYFILE_EXCL);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
}
