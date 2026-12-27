English | [简体中文](zh-CN/04-repair-and-rename.md)

# Repairing links and renaming files

`dita-fix` changes a project: it repairs references to files that are not there, and it renames or moves a file or
folder together with every reference to it. It is the command-line version of what `dita-mcp` can preview and apply
for an agent, and both write through the same library, so their results are byte-for-byte identical.

## The safety model

- **Dry run by default.** Every command shows what it would change and writes nothing until `--write` is passed.
- **Minimal edits.** Only reference text changes. Everything else in the file is kept byte for byte: line endings,
  BOM, DOCTYPE, spacing.
- **Root-confined.** Nothing is written outside the read root, whether by `../`, an absolute path or a symbolic link.
- **Stale files refused.** A file that changed between reading and writing is refused, and then none is written.
- **Atomic per file, rollback across files.** Each file is replaced through a temporary sibling and a rename, so an
  interrupted write never leaves a truncated file. If a step fails halfway or the final move is refused, files already
  written are restored from the text they had and the error says so. If a file cannot be restored, or someone else
  changed it after it was written, it is left alone and named in the error.
- **Not all-or-nothing across files if the process is killed.** A process killed between two files can leave part of
  the plan applied and a temporary sibling beside a file. There is no recovery mechanism for that. Run it in version
  control and review the diff before committing.

Exit codes differ by subcommand: for `links`, `0` means everything found is repaired (or would be) and `1` means
some references need a person's decision; `rename` exits `0` when it succeeds (with or without `--write`). Both exit
`2` when the command itself fails.

## `dita-fix links`: repair broken references

It looks, in every file the maps reach, at references to a file that is not there (`href`, `conref`, `conrefend`,
`data`, `longdescref`) and searches the root for a file of that name:

| What exists | What `links` does |
| --- | --- |
| One file of that name | Points the references at it. |
| One file differing in case only | Lists it. It is a different file on Linux, so it is repaired only with `--accept-case`. |
| Several files of that name | Lists the candidates, best first. A person chooses. |
| Nothing of that name | Lists it. |
| Inside a git submodule declared in `.gitmodules` | Lists it with its candidates, never repairs it by name: a same-named file outside the submodule is a different file. |

The candidate choice comes from core (`proposeFixes`), the same one the VS Code DITA Viewer offers. A reference is
repaired only when the answer is certain; everything else is listed, never guessed. Names are compared as Linux
compares them, on every system. `.gitmodules` is read in every folder above the missing file, including folders
above the root of the run, so the root may be a folder below the repository top. A `conrefend` beside a `conkeyref`
(with no `conref` fallback) is not a reference of its own: DITA 1.3 replaces its file and topic with the topic the
key addresses, so `links` neither checks nor repairs the path written there.

The search covers every folder under the root except `node_modules`, `.git`, and the build folders directly at the top
(`out`, `dist`, `build`, `temp`). A folder that cannot be read is named in a warning, and then nothing is repaired by
name: if part of the tree was invisible, no name is known to be unique. The references are listed instead.

```bash
# see the plan
dita-fix links --map maps/guide.ditamap

# see the edits with line and column
# topics/welcome.dita:7:24  installation.dita -> setup/installation.dita

# apply it
dita-fix links --map maps/guide.ditamap --write

# also accept a file that differs only in the case of its name
dita-fix links --map maps/guide.ditamap --accept-case --write
```

Limits to know:

- References are only looked for in files the maps reach. A broken reference in a file no map reaches is not found;
  set `"orphans"` in `dita-check.json` and run `dita-check` first to see whether such files exist.
- When the run has a DITAVAL (`--ditaval`, or per-map in the config), a reference written in content the DITAVAL
  leaves out is not looked at, matching `dita-check`. A warning says how many were left out. To repair those too, run
  without the DITAVAL.
- The command repairs what it is certain of and lists the rest. With `--write` it applies the repairs it found and
  still exits `1` because some references are left: decide on the listed ones (fix the map by hand or remove the
  reference) and run again.

A typical loop after moving files outside the tools:

```bash
dita-check                                   # shows missing references and suggests dita-fix links
dita-fix links                               # inspect the plan
dita-fix links --write                       # apply
dita-check                                   # should now be clean (or only unrelated findings)
```

## `dita-fix rename`: move a file or folder with its references

`dita-fix rename <from> <to>` renames or moves a file or a folder and rewrites every reference to it, including
`href`, `keyref`, `conref`, `conkeyref` and key definitions. Relative references **inside** the moved file are
rewritten too, because they depend on where the file is. Paths are relative to the current folder.

A folder is renamed by naming it; its contents move with it and references inside its files are adjusted for the new
place. Missing folders above `<to>` are created.

```bash
# preview a move
dita-fix rename topics/setup/installation.dita topics/installation.dita

# apply it
dita-fix rename topics/setup/installation.dita topics/installation.dita --write

# rename and reorganize a whole folder
dita-fix rename topics/old topics/new --write
```

It refuses, and changes nothing, when:

- `<from>` does not exist;
- `<to>` exists (nothing is overwritten);
- either path is outside the root;
- a folder would move into itself;
- a file is in the way of the new folders above `<to>`.

Differences from `links`:

- **A DITAVAL is not applied to a rename**, though it is to `links`. A rename changes the source of every build, so a
  reference in content one DITAVAL leaves out is rewritten too. A warning says the DITAVAL was not applied. This is
  expected.
- **`dita-check.json` is not rewritten.** When it names the renamed file or folder (as a `map`, `ditaval`, `baseline`,
  `orphans.ignore` path or `terms` path), a warning says which key; edit the file yourself.
- **The baseline is not rewritten.** If `baseline` lists findings under the renamed path, a warning says how many:
  `dita-check` will report them as new until those entries name the new path. Run
  `dita-check --update-baseline` after the rename.
- **Unreached files are named, not rewritten.** References are rewritten in every file the run's maps reach and in
  every file of a renamed folder. A file elsewhere under the root that the maps do not reach and that holds a
  reference the rename would change is named in a warning, with how many references, so the move does not silently
  break a second root map, a translation or a bookmap. Name the maps that reach it to have it rewritten. A file it
  could not search (not UTF-8, unreadable folder, more files than the 100,000 it looks at, or a file the maps name
  outside the root, for example through a symbolic link that leads out of it) is named too.

Here too, set `"orphans"` in `dita-check.json` and run `dita-check` first to see whether topics no map reaches exist.
For a folder rename, a file added, removed or changed after an agent preview (see `dita-mcp`) is refused; for the CLI,
the plan is computed and applied in one run.

## Options

```
--map <file>      a map to start from; may be given more than once
--root <dir>      what may be read and written
--ditaval <file>  (links) apply a DITAVAL file to every map of the run
--config <file>   read this config file instead of dita-check.json
--write           make the changes
--accept-case     (links) also repair a name that differs in case only
--json            print the result as JSON
```

The full option list and the troubleshooting table are in the [dita-fix README](../../packages/dita-fix/README.md).

## A checklist for risky renames

1. Run `dita-check` (with `orphans` enabled once) and note existing findings.
2. Run `dita-fix rename` without `--write`; read the edits and every warning.
3. If warnings name a config key, a baseline, or unreached files, decide about them before applying.
4. Apply with `--write`.
5. Run `dita-check`; if the baseline now reports moved findings as new, `dita-check --update-baseline` and review the
   baseline diff.
6. Review the whole diff in version control before committing.
