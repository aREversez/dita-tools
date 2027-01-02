# dita-fix

> Part of [dita-tools](https://github.com/aREversez/dita-tools#which-tool-do-i-need), a set of command-line and agent
> tools for DITA projects.

A command that repairs a DITA project, built on [`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core).
It writes files, so it **shows what it would change and writes nothing unless you pass `--write`**.

```
dita-fix links --map guide.ditamap            # show the repairs
dita-fix links --map guide.ditamap --write    # make them
dita-fix rename topics/usage.dita topics/using.dita --map guide.ditamap --write
```

It needs Node 20 or later and no editor. It does not validate against a schema; for that keep DITA-OT or a RELAX NG
validator in the build, and [`dita-check`](https://www.npmjs.com/package/dita-check) for the references.

## links: repair broken references

`dita-fix links` finds, in every file the maps reach, the references to a file that is not there (`href`,
`conref`, `conrefend`, `data`, `longdescref`) and looks for the file by name in the project. What it does with
each missing file:

| What exists | What `links` does |
| --- | --- |
| One file of that name | Points the references at it. |
| One file whose name differs in case only | Lists it. Another file on Linux, so it is repaired only with `--accept-case`. |
| Several files of that name | Lists the candidates, best first. A person chooses. |
| Nothing of that name | Lists it. |
| Inside a git submodule declared in `.gitmodules` | Lists it with its candidates, never repairs it by name: a file of that name outside the submodule is a different file. |

The choice of candidate is core's (`proposeFixes`), the same one the VS Code DITA Viewer offers. A reference is
repaired only when the answer is certain; everything else is listed, never guessed. Names are compared as Linux
compares them, on every system, so what is repaired here is what breaks a Linux CI job. `.gitmodules` is read in
every folder above the missing file, including folders above the run root, so `--root` may be a folder below the
repository top. A reference into a submodule is not a reference to a same-named file of this repository, so it is
listed with `inside a git submodule declared in .gitmodules; not repaired by name`.

The search for a name covers every folder under the root, except `node_modules`, `.git` and the build folders at the
top (`out`, `dist`, `build`, `temp`). A folder that cannot be read (a permission error) is named in a warning, and
then nothing is repaired by name, not even a name found once or, with `--accept-case`, one that differs in case only:
a file of that name in the folder would not be seen, so no name is known to be the only one. The references are
listed instead.

When the run has a DITAVAL (`--ditaval`, or a `ditaval` on a map in `dita-check.json`), a reference written in
content the DITAVAL leaves out is not looked at, as `dita-check` does not report it either; a warning says how many
were left out. A topic that only excluded content reaches is not read at all.

References are looked for only in the files the maps reach: a broken reference in a file no map reaches is not
found. Set `"orphans"` in `dita-check.json` and run `dita-check` first to see whether the project has such files.
A name is looked for among the files of the root. `node_modules` and `.git` are left out, and so are `out`, `dist`,
`build` and `temp` directly under the root, where a build writes its output: a file that exists only there is not
repaired to, and the reference is listed as nothing of that name.

A `conrefend` beside a `conkeyref` (with no `conref` fallback) is not a reference of its own: DITA 1.3 replaces its
file and topic with the topic the key addresses, so the path written there is not checked or repaired. With a
`conref` fallback it is checked as written.

Exit code: `0` everything that was found is repaired (or would be), `1` some references are left that need a
decision, `2` the command failed.

## rename: move a file or folder with its references

`dita-fix rename <from> <to>` renames or moves a file or a folder and rewrites every reference to it, so the project
has no new broken reference. Paths are relative to the current folder. A folder is renamed by naming it. The
relative references *inside* a moved file are rewritten too, because they depend on where the file is. A folder
inside a renamed folder that cannot be read (a permission error) is named in a warning: the files in it are moved
with the folder, and their relative references are not rewritten.

It refuses, and changes nothing, when `<from>` does not exist, when `<to>` exists (nothing is overwritten), when
either is outside the root, when a folder would move into itself, and when a file is in the way of the new folders
above `<to>`. Missing folders above `<to>` are created.

A DITAVAL is not applied to a rename, though it is to `links`: a rename changes the source of every build, so a
reference in content that one DITAVAL leaves out is rewritten too, and a warning says the DITAVAL was not applied.
`dita-check.json` is not rewritten. When it names the renamed file or folder (as a map, a `ditaval`, the `baseline`,
an `orphans.ignore` path or a `terms` path), a warning says which key, and you edit it. When the `baseline` lists findings under
the renamed file or folder, a warning says how many, because `dita-check` will report them as new until those
entries name the new path; the baseline is not rewritten.

References are rewritten in every file the maps reach, and in every file of a renamed folder. **A file that the maps
of the run do not reach, outside the renamed folder, is not rewritten**: a reference there to the renamed file would
break. The plan looks for such files under the root (a second root map, a translation, a bookmap of the same topics)
and names each one that holds a reference the rename would change, with how many, in a warning; name the maps that
reach it to have them rewritten. A file it could not search (not UTF-8, or a folder it could not read, a file the
maps name outside the root or through a symbolic link that leads out of it, or more files than the 100,000 it looks
at) is named in a warning too. Set `"orphans"` in `dita-check.json` and run `dita-check`
first to see whether the project has topics no map reaches.

## What gets written

- Only the references, as small text edits. The rest of the file is kept byte for byte: line endings, a byte order
  mark, the DOCTYPE, the spacing.
- A file that changed between reading and writing is refused, and then none is written.
- A path outside the root is refused, and then none is written: nothing is written below another folder, even if a
  plan names it, whether by `../`, by an absolute path or through a symbolic link.
- Each file is replaced atomically, through a temporary sibling and a rename, so a failed write leaves no file cut.
  The files are replaced one by one. If a write fails half-way (a full disk, a locked file), or the final move is
  refused, the files already written are put back from the text they had, and the error says so. A process killed
  between two files can leave part of the plan applied, and a temporary sibling beside a file it was replacing, with
  no recovery mechanism. If one of them cannot be put back, or was changed by someone else after it was written and
  is left as it is, the error names it. Run it in a repository all the same, and review the result with your
  version control before you commit.

## Limits

- `links` repairs only a reference to a file that is not there. An undefined key, or a topic or element id that does
  not exist in a file that does, is `dita-check`'s to report and yours to fix.
- It does not guess: with several files of the name, or none, the reference is listed.
- `links` looks only in files the maps reach. `rename` warns about references in other files under the root and does
  not rewrite them.
- `dita-check.json` and the baseline are never rewritten; a warning says what in them names the old path.
- One `rename` moves one file or folder.
- A write is atomic for each file, not across files.
- No schema validation.

## The project

`dita-fix` reads the same `dita-check.json` as `dita-check` and `dita-mcp`: `root`, and `maps` (each with an
optional `ditaval`). It reads the file as strictly as `dita-check` does: an unknown key, or the name of a check
core does not know, is an error. Precedence: what the command line names (`--map`, `--root`, `--ditaval`), then
`dita-check.json`, then the repository of the first map, then, when the map is in no repository, the map's own
folder, grown to hold the files the maps name that exist (so `maps/` beside `topics/` works). Nothing outside the
root is read or written. What the growth cannot reach is a file that is not there any more, such as the old place
of a moved topic: the reference to it is reported as broken, a repair never looks for the file outside the root,
and a rename does not rewrite references held there. `dita-fix` says so in a warning when it had to leave files
out of a root it worked out itself; pass `--root` with the folder of the whole project. A file the maps name outside
a named or repository root is named in a warning as well.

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

## Troubleshooting

| You see | Why | What to do |
| --- | --- | --- |
| `no repository was found above the map` | Nothing named a root and there is no `.git`, so the root was taken from the map and files the project names lie outside it. | Pass `--root` with the folder of the whole project. |
| `is outside the root` | A map, DITAVAL or path is not below the root. | Widen `--root` (or `root` in `dita-check.json`), or name a path inside it. |
| `not a DITAVAL file` | The file given as a DITAVAL has another root element. | Give the `.ditaval` file, whose root element is `<val>`. |
| `in content the DITAVAL leaves out` | `links` does not look at references a build would not contain. | Run without the DITAVAL to repair those too. |
| `the DITAVAL was not applied` | `rename` changes the source of every build, so it rewrites all references. | Nothing: this is expected. |
| `is not valid UTF-8` | The file is not searched or rewritten, so references in it keep the old path. | Save the file as UTF-8 and change the `encoding` in its XML declaration to match. |
| `not reached by the maps of this run` | A file outside these maps could not be checked for references to what moves. | Make it UTF-8, or update it by hand. |
| `lies outside the root and was not read` | A map names a file outside the root, for example through a symbolic link that leads out of it; its references are not rewritten. | Widen `--root`, or move the file inside the root. |
| `could not be read` | A folder is closed to you, so what it holds was not searched. | Give yourself read access and run again before writing. |
