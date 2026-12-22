// One project that has what the extractor has to tell apart: reused content, keys, code, a DITAVAL, a nested topic,
// a table, a task, Chinese text, and a topic that two maps publish under different keys. The golden test of the feed
// and the tests of the search mode read the same files, so a change of the feed shows up as a change of a golden file.

import { MAP_HEAD, TOPIC_HEAD } from './helpers';

const TASK_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE task PUBLIC "-//OASIS//DTD DITA Task//EN" "task.dtd">\n';
const keydef = (name: string): string => `<keydef keys="product"><topicmeta><keywords><keyword>${name}</keyword></keywords></topicmeta></keydef>`;

export const FIXTURE: Record<string, string> = {
  'guide.ditamap':
    `${MAP_HEAD}<map xml:lang="en-US"><title>Guide</title>\n${keydef('Acme Solver')}\n` +
    '<topicref href="topics/intro.dita"/>\n<topicref href="topics/saving.dita"/>\n<topicref href="topics/shared.dita"/>\n<topicref href="topics/admin.dita" audience="admin"/>\n</map>\n',
  'other.ditamap': `${MAP_HEAD}<map><title>Other</title>\n${keydef('Bolt Solver')}\n<topicref href="topics/intro.dita"/>\n</map>\n`,
  'admin.ditaval': '<val><prop att="audience" val="admin" action="exclude"/></val>\n',
  'topics/intro.dita':
    `${TOPIC_HEAD}<topic id="intro">\n<title>About <ph keyref="product"/></title>\n<shortdesc>Install and run the solver.</shortdesc>\n<body>\n` +
    '<p>Open <ph keyref="product"/> now.</p>\n' +
    '<p conref="shared.dita#shared/warn"/>\n' +
    '<ul conref="shared.dita#shared/list"/>\n' +
    '<codeblock>solve --mesh a.msh\n  --out result.dat   </codeblock>\n' +
    '<section id="req"><title>Requirements</title>\n<p>Windows 11 or later.</p>\n' +
    '<table><tgroup cols="2"><tbody><row><entry>Memory</entry><entry>8 GB</entry></row></tbody></tgroup></table>\n</section>\n' +
    '<p audience="admin">Admins only.</p>\n</body>\n</topic>\n',
  'topics/saving.dita':
    `${TASK_HEAD}<task id="saving">\n<title>Saving documents</title>\n<taskbody>\n<context>Work is kept in a file.</context>\n` +
    '<steps><step><cmd>Select <uicontrol>File</uicontrol>, then <uicontrol>Save As</uicontrol>.</cmd><info>Choose a folder.</info></step></steps>\n' +
    '</taskbody>\n<topic id="sync"><title>Synchronizing</title><body>\n' +
    '<p xml:lang="zh-CN">自动同步功能支持多设备。</p>\n<!-- a comment -->\n<p>Hidden <indexterm>term</indexterm>index.</p>\n' +
    '<foo class="- topic/p my/foo ">Special</foo>\n</body></topic>\n</task>\n',
  'topics/shared.dita':
    `${TOPIC_HEAD}<topic id="shared">\n<title>Shared</title>\n<body>\n<p id="warn">Do not remove the mesh.</p>\n<ul id="list"><li>Check the mesh.</li><li>Run <codeph>solve</codeph>.</li></ul>\n</body>\n</topic>\n`,
  'topics/admin.dita': `${TOPIC_HEAD}<topic id="admin"><title>Admin</title><body><p>Admin topic.</p></body></topic>\n`,
};
