import { execFileSync } from "node:child_process";
for (const fixed of [false, true])
  for (const file of ["agent.mjs", "openai.mjs"]) {
    console.log(file, fixed ? "patched" : "original");
    execFileSync(
      process.execPath,
      [
        ...(fixed ? ["--import", "./fix.mjs"] : []),
        file,
        ...process.argv.slice(2),
        ...(fixed ? ["--fixed"] : []),
      ],
      { stdio: "inherit" },
    );
  }
