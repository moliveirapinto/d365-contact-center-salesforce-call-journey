const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const lwc = path.join(__dirname, '../source/lwc');
const source = fs.readFileSync(path.join(lwc, 'callTimeline/callTimeline.js'), 'utf8');
const template = fs.readFileSync(path.join(lwc, 'callTimeline/callTimeline.html'), 'utf8');
const icons = fs.readFileSync(path.join(lwc, 'callTimeline/icons.js'), 'utf8');

function setup() {
    const iconContext = {};
    vm.runInNewContext(icons.replace('export function iconSrc', 'function iconSrc') + '\nthis.iconSrc = iconSrc;', iconContext);
    const script = source
        .replace(/^import .*;\n/gm, '')
        .replace(/@wire\([\s\S]*?\)\s*(?=wiredSingle|wiredCalls)/g, '')
        .replace(/@api\s+/g, '')
        .replace('export default class CallTimeline', 'class CallTimeline') + '\nthis.CallTimeline = CallTimeline;';
    let modalOptions;
    const context = {
        LightningElement: class {},
        NavigationMixin: (base) => base,
        iconSrc: iconContext.iconSrc,
        LOCALE: 'en-US',
        TIME_ZONE: 'UTC',
        CallRecordingModal: { open: (options) => { modalOptions = options; } },
        refreshApex() {},
        setTimeout,
        clearTimeout
    };
    vm.runInNewContext(script, context);
    return { timeline: new context.CallTimeline(), getModal: () => modalOptions };
}

function record(id, channel, extra = {}) {
    const values = {
        Status__c: 'Completed',
        Channel__c: channel,
        Call_Received__c: '2026-01-01T10:00:00Z',
        Agent_Connected__c: '2026-01-01T10:01:00Z',
        Call_Ended__c: '2026-01-01T10:05:00Z',
        Caller_Phone__c: null,
        Talk_Time_Seconds__c: 100,
        Recording_Url__c: 'https://example.com/conversation',
        ...extra
    };
    return { id, fields: Object.fromEntries(Object.entries(values).map(([field, value]) => [field, { value }])) };
}

function open(timeline, id) {
    timeline.openRecording({ preventDefault() {}, currentTarget: { dataset: { id } } });
}

test('chat shows the contact display name or a neutral fallback without a caller phone', () => {
    const { timeline } = setup();
    const chat = record('chat', 'Live chat', { Contact__c: '003' });
    chat.fields.Contact__c.displayValue = 'Alex Example';
    const view = timeline.toView(chat);
    assert.equal(view.customer, 'Alex Example');
    assert.equal(view.customerLabel, 'Customer');
    assert.equal(view.steps[0].label, 'Chat started');
    assert.match(view.steps[3].meta, /^accepted /);
    assert.equal(view.actionLabel, 'Transcript');
    assert.equal(view.talk, null);
    assert.equal(timeline.toView(record('unknown', 'Live chat')).customer, 'Unknown customer');
    assert.equal(timeline.toView(record('no-display', 'Live chat', { Contact__c: '003' })).customer, 'Unknown customer');
    assert.match(template, /lwc:if=\{c\.customer\}/);
    assert.match(template, /\{c\.customerLabel\}/);
});

test('voice keeps its caller, wording, and missing-channel fallback', () => {
    const { timeline } = setup();
    const voice = timeline.toView(record('voice', 'Voice call', { Caller_Phone__c: '555' }));
    assert.equal(voice.customer, '555');
    assert.equal(voice.customerLabel, 'Caller');
    assert.equal(voice.steps[0].label, 'Call received');
    assert.match(voice.steps[3].meta, /^answered /);
    assert.equal(voice.actionLabel, 'Recording & transcript');
    assert.equal(voice.talk, '1m 40s');
    assert.equal(timeline.toView(record('missing', undefined)).headerTitle, 'Inbound voice call');
    assert.equal(timeline.toView(record('no-phone', 'Voice call')).customer, null);
});

test('emoji-prefixed record names are preserved without duplicating titles', () => {
    const { timeline } = setup();
    for (const [channel, name, header] of [
        ['Chat', '💬 Chat received on Thu, Jan 1', 'Inbound chat'],
        ['Voice call', '📞 Phone call received on Thu, Jan 1', 'Inbound voice call']
    ]) {
        const view = timeline.toView(record('id', channel, { Name: name }));
        assert.equal(view.name, name);
        assert.equal(view.headerTitle, header);
    }
    assert.match(template, /title=\{c\.name\}/);
});

test('list and modal distinguish chat, voice, mixed, and empty records', () => {
    const { timeline, getModal } = setup();
    assert.equal(timeline.listTitle, 'Contact Center Timeline');
    assert.equal(timeline.hasCalls, false);
    assert.match(template, /No contact center conversations linked to this record yet\./);
    timeline.records = [record('voice', 'Voice call')];
    assert.equal(timeline.listTitle, 'Contact Center Timeline');
    assert.equal(timeline.callCountLabel, '1 conversation');
    timeline.records = [record('chat', 'Live chat')];
    assert.equal(timeline.listTitle, 'Contact Center Timeline');
    assert.equal(timeline.callCountLabel, '1 conversation');
    timeline.records.push(record('voice', 'Voice call'));
    assert.equal(timeline.callCountLabel, '2 conversations');
    open(timeline, 'chat');
    assert.equal(getModal().label, 'Chat transcript');
    assert.match(getModal().loadingMessage, /chat/);
    open(timeline, 'voice');
    assert.equal(getModal().label, 'Call recording and transcript');
    assert.match(getModal().loadingMessage, /call/);
});

test('chat uses real non-empty icons distinct from voice', () => {
    const { timeline } = setup();
    const chat = timeline.toView(record('chat', 'Live chat'));
    const voice = timeline.toView(record('voice', 'Voice call'));
    for (const uri of [chat.headerIcon, chat.steps[0].icon, chat.playIcon, voice.headerIcon, voice.playIcon]) {
        const svg = decodeURIComponent(uri.split(',')[1]);
        assert.match(svg, /^<svg .*<path d=".+".*<\/svg>$/);
    }
    assert.notEqual(chat.headerIcon, voice.headerIcon);
    assert.notEqual(chat.playIcon, voice.playIcon);
});
