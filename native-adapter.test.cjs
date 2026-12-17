const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scriptPath = path.join(__dirname, 'chatgpt-conversation-navigator.user.js');
const scriptSource = fs.readFileSync(scriptPath, 'utf8');

function loadCore(fixture) {
    const sandbox = {
        module: {exports: {}}, document: undefined, URL,
        __onFactorySourceRead(factory) {
            if (fixture && fixture.factorySet.has(factory)) fixture.scanCounter.count++;
        }
    };
    vm.runInNewContext(
        'const original = Function.prototype.toString; Function.prototype.toString = function() { globalThis.__onFactorySourceRead(this); return Reflect.apply(original, this, []); };',
        sandbox
    );
    vm.runInNewContext(scriptSource, sandbox, {filename: scriptPath});
    return sandbox.module.exports;
}

const BASE_NAMES = {
    ids: {
        scope: 'OW', state: 'Mr', pagination: 'FG', loader: 'jfi',
        react: 'v7', hooks: 'hooks', history: 'M3K'
    },
    exports: {
        scope: 'a', state: 'j', pagination: 'c', account: 'accountSelector', loader: 'b',
        react: 'flushSync', hookScope: 'useScope', hookValue: 'useValue', history: 'a'
    },
    locals: {
        scopeToken: 'scopeToken', stateSelector: 'conversationStateSelector',
        paginationSelector: 'paginationSelector', accountSelector: 'accountSelector', flushSync: 'flushSync',
        hookScope: 'useScope', hookValue: 'useValue',
        loaderFunction: 'previousPage', componentFunction: 'HistoryComponent',
        scopeDep: 'scopeTokenDep', stateDep: 'stateSelectorDep',
        paginationDep: 'paginationDep', loaderDep: 'loaderDep',
        reactDep: 'reactDep', hooksDep: 'hooksDep',
        scopeValue: 'scope', keyValue: 'key', pageValue: 'page',
        conversationValue: 'conversationId', callbackValue: 'loadPrevious',
        factoryModuleArg: 'module', factoryExportsArg: 'exports', factoryRequireArg: 'require',
        loaderScopeArg: 'scope', loaderCidArg: 'cid', loaderFlushArg: 'flush'
    }
};

function mergeNames(overrides = {}, base = BASE_NAMES) {
    return {
        ids: {...base.ids, ...(overrides.ids || {})},
        exports: {...base.exports, ...(overrides.exports || {})},
        locals: {...base.locals, ...(overrides.locals || {})}
    };
}

function member(alias, name, style) {
    if (style === 'bracket' || !/^[A-Za-z_$][\w$]*$/.test(name)) {
        return alias + '[' + JSON.stringify(name) + ']';
    }
    return alias + '.' + name;
}

function invoke(expression, style) {
    return style === 'babel' ? '(0,' + expression + ')' : expression;
}

function exportStatement(local, name, style, locals) {
    const requireArg = locals.factoryRequireArg;
    const exportsArg = locals.factoryExportsArg;
    if (style === 'namespace') {
        return requireArg + '.d(' + exportsArg + ', {' + JSON.stringify(name) + ': () => ' + local + '});';
    }
    if (style === 'bracket' || !/^[A-Za-z_$][\w$]*$/.test(name)) {
        return exportsArg + '[' + JSON.stringify(name) + '] = ' + local + ';';
    }
    return exportsArg + '.' + name + ' = ' + local + ';';
}

function makeFixture({
    names: namesOverrides = {},
    referenceStyle = 'dot',
    callStyle = 'direct',
    exportStyle = 'direct',
    pagination = {
        complete: false, cursor: 'cursor-1', hasLoadedOlderPages: false,
        hasError: false, isLoading: false, oldestMessageId: 'message-1'
    },
    missingExport = null,
    invalidStateSelector = false,
    decoys = false,
    realShape = false,
    inlineExportTables = false,
    wrappedFlushCallback = false,
    lazyImports = false,
    siblingHistoryExport = false,
    alternateGraph = null,
    scopeStorage = 'ref',
    routeId = 'chat-1'
} = {}) {
    const names = mergeNames(namesOverrides);
    const chatId = 'chat-1';
    const stateKey = 'state-chat-1';
    const scanCounter = {count: 0};
    const factorySet = new WeakSet();
    const moduleTableStats = {enumerations: 0, factoryReads: new Map()};
    const factoryTable = Object.create(null);
    const moduleMap = new Proxy(factoryTable, {
        ownKeys(target) {
            moduleTableStats.enumerations++;
            return Reflect.ownKeys(target);
        },
        get(target, property, receiver) {
            if (Object.prototype.hasOwnProperty.call(target, property)) {
                moduleTableStats.factoryReads.set(
                    property,
                    (moduleTableStats.factoryReads.get(property) || 0) + 1
                );
            }
            return Reflect.get(target, property, receiver);
        }
    });
    const moduleCache = Object.create(null);
    const values = {
        scopeToken: {__scopeBrand: 'AppScope', id: Symbol('AppScope')},
        stateSelector: invalidStateSelector ? null : function stateSelector() {},
        paginationSelector: function paginationSelector() {},
        accountSelector: function accountSelector() {},
        loadCalls: 0,
        flushCalls: 0,
        unrelatedFactoryExecutions: 0
    };

    function createFactory(body, locals) {
        const factory = new Function(
            locals.factoryModuleArg,
            locals.factoryExportsArg,
            locals.factoryRequireArg,
            body
        );
        factorySet.add(factory);
        return factory;
    }

    function addFactory(id, body, graphNames = names) {
        factoryTable[id] = createFactory(body, graphNames.locals);
    }

    function requireModule(id) {
        if (!Object.prototype.hasOwnProperty.call(moduleMap, id)) throw new Error('Unknown module ' + id);
        if (moduleCache[id]) return moduleCache[id].exports;
        const module = {exports: {}};
        moduleCache[id] = module;
        moduleMap[id](module, module.exports, requireModule);
        return module.exports;
    }

    requireModule.m = moduleMap;
    requireModule.c = moduleCache;
    requireModule.__fixtureValues = values;
    requireModule.zO = id => ({get a() { return requireModule(id); }});
    requireModule.d = (exportsObject, definitions, values) => {
        for (const key of Object.keys(definitions)) {
            if (Object.prototype.hasOwnProperty.call(exportsObject, key)) continue;
            Object.defineProperty(exportsObject, key, {
                enumerable: true, get: definitions[key]
            });
        }
        for (const key of Object.keys(values || {})) {
            if (Object.prototype.hasOwnProperty.call(exportsObject, key)) continue;
            exportsObject[key] = values[key];
        }
    };

    function addExport(kind, local) {
        if (missingExport === kind) return '';
        return exportStatement(local, names.exports[kind], exportStyle, names.locals);
    }

    function importStatement(locals, alias, id, lazyMode) {
        const requireCall = locals.factoryRequireArg + (lazyMode ? '.zO' : '');
        return 'const ' + alias + ' = ' + requireCall + '(' +
            JSON.stringify(id) + (lazyMode ? ', ' + lazyMode : '') + ');';
    }

    const requireArg = names.locals.factoryRequireArg;
    addFactory(names.ids.scope, [
        'const ' + names.locals.scopeToken + ' = ' + requireArg + '.__fixtureValues.scopeToken;',
        addExport('scope', names.locals.scopeToken)
    ].filter(Boolean).join('\n'));
    addFactory(names.ids.state, [
        'const ' + names.locals.stateSelector + ' = ' + requireArg + '.__fixtureValues.stateSelector;',
        addExport('state', names.locals.stateSelector)
    ].filter(Boolean).join('\n'));
    addFactory(names.ids.pagination, [
        'const ' + names.locals.paginationSelector + ' = ' + requireArg + '.__fixtureValues.paginationSelector;',
        'const ' + names.locals.accountSelector + ' = ' + requireArg + '.__fixtureValues.accountSelector;',
        addExport('pagination', names.locals.paginationSelector),
        addExport('account', names.locals.accountSelector)
    ].filter(Boolean).join('\n'));
    addFactory(names.ids.react, [
        'const ' + names.locals.flushSync + ' = function(callback) { ' + requireArg + '.__fixtureValues.flushCalls++; return callback(); };',
        addExport('react', names.locals.flushSync)
    ].filter(Boolean).join('\n'));
    addFactory(names.ids.hooks, [
        'const ' + names.locals.hookScope + ' = function() {};',
        'const ' + names.locals.hookValue + ' = function() {};',
        exportStatement(names.locals.hookScope, names.exports.hookScope, exportStyle, names.locals),
        exportStatement(names.locals.hookValue, names.exports.hookValue, exportStyle, names.locals)
    ].join('\n'), names);

    function makeLoaderBody(graphNames, suffix = '') {
        const l = graphNames.locals;
        const paginationNamespace = lazyImports ? l.paginationDep + '.a' : l.paginationDep;
        const paginationRef = member(paginationNamespace, graphNames.exports.pagination, referenceStyle);
        const accountRef = member(paginationNamespace, graphNames.exports.account, referenceStyle);
        const scopeArg = l.loaderScopeArg, cidArg = l.loaderCidArg, flushArg = l.loaderFlushArg;
        return [
            importStatement(l, l.paginationDep, graphNames.ids.pagination, lazyImports ? 8 : null),
            'async function ' + l.loaderFunction + '(' + scopeArg + ', ' + cidArg + ', ' + flushArg + ') {',
            '    ' + scopeArg + '.get(' + accountRef + ');',
            '    let page = ' + scopeArg + '.get(' + paginationRef + ', ' + cidArg + ');',
            '    if (!page || page.complete || page.isLoading || !page.cursor || !page.oldestMessageId) return null;',
            '    const queryKey = ["chatgpt-conversation-page", ' + cidArg + '];',
            '    const endpoint = "/conversations/{conversation_id}/messages";',
            '    ' + l.factoryRequireArg + '.__fixtureValues.loadCalls++;',
            '    const result = await ' + l.factoryRequireArg + '.__fixtureValues.safeGet(endpoint, {queryKey: queryKey, cursor: page.cursor});',
            '    ' + flushArg + '(() => result);',
            '    return result;',
            '}',
            exportStatement(l.loaderFunction, graphNames.exports.loader, exportStyle, l),
            suffix
        ].join('\n');
    }

    function makeInlineLoaderBody(graphNames) {
        const l = graphNames.locals;
        const paginationRef = member(l.paginationDep, graphNames.exports.pagination, referenceStyle);
        const accountRef = member(l.paginationDep, graphNames.exports.account, referenceStyle);
        const scopeArg = l.loaderScopeArg, cidArg = l.loaderCidArg, flushArg = l.loaderFlushArg;
        return [
            'const ' + l.paginationDep + ' = ' + l.factoryRequireArg + '(' + JSON.stringify(graphNames.ids.pagination) + ');',
            l.factoryRequireArg + '.d(' + l.factoryExportsArg + ', {}, {' + JSON.stringify(graphNames.exports.loader) + ': async function(' + scopeArg + ', ' + cidArg + ', ' + flushArg + ') {',
            '    ' + scopeArg + '.get(' + accountRef + ');',
            '    let page = ' + scopeArg + '.get(' + paginationRef + ', ' + cidArg + ');',
            '    if (!page || page.complete || page.isLoading || !page.cursor || !page.oldestMessageId) return null;',
            '    const queryKey = ["chatgpt-conversation-page", ' + cidArg + '];',
            '    const endpoint = "/conversations/{conversation_id}/messages";',
            '    ' + l.factoryRequireArg + '.__fixtureValues.loadCalls++;',
            '    const result = await ' + l.factoryRequireArg + '.__fixtureValues.safeGet(endpoint, {queryKey: queryKey, cursor: page.cursor});',
            '    const nestedArrow = () => result;',
            '    const nestedBlock = () => { return result; };',
            '    ' + flushArg + '(() => result);',
            '    return result;',
            '}});'
        ].join('\n');
    }

    function makeComponentBody(graphNames) {
        const l = graphNames.locals;
        const e = graphNames.exports;
        const ids = graphNames.ids;
        const scopeRef = member(lazyImports ? l.scopeDep + '.a' : l.scopeDep, e.scope, referenceStyle);
        const stateRef = member(l.stateDep, e.state, referenceStyle);
        const paginationRef = member(lazyImports ? l.paginationDep + '.a' : l.paginationDep, e.pagination, referenceStyle);
        const loaderRef = member(lazyImports ? l.loaderDep + '.a' : l.loaderDep, e.loader, referenceStyle);
        const flushRef = member(lazyImports ? l.reactDep + '.a' : l.reactDep, e.react, referenceStyle);
        const useScopeRef = member(l.hooksDep, e.hookScope, referenceStyle);
        const useValueRef = member(l.hooksDep, e.hookValue, referenceStyle);
        let loaderFlushArgument = flushRef;
        if (wrappedFlushCallback) {
            const wrapperBody = wrappedFlushCallback === 'shadow-only'
                ? 'const ' + l.reactDep + ' = {}; ' + invoke(flushRef, callStyle) + '(e);'
                : 'const nestedArrow = () => ' + invoke(flushRef, callStyle) + '(e); ' +
                    'if (false) { const e = () => {}; const ' + l.reactDep + ' = {}; ' +
                    invoke(flushRef, callStyle) + '(e); } ' +
                    'const previous = e.fixtureMarker; e.fixtureMarker = true; ' +
                    invoke(flushRef, callStyle) + '(e); ' +
                    (wrappedFlushCallback === 'multiple'
                        ? invoke(useScopeRef, callStyle) + '(e); '
                        : '') +
                    'e.fixtureMarker = previous;';
            loaderFlushArgument = 'e => { ' + wrapperBody + ' }';
        }

        if (realShape) {
            const req = l.factoryRequireArg;
            const scopeRef = member('l', e.scope, referenceStyle);
            const stateRef = member('u', e.state, referenceStyle);
            const paginationRef = member('p', e.pagination, referenceStyle);
            const loaderRef = member('d', e.loader, referenceStyle);
            const flushRef = member('i', e.react, referenceStyle);
            const useScope = member('h', e.hookScope, referenceStyle);
            const useValue = member('h', e.hookValue, referenceStyle);
            return [
                'const l = ' + req + '(' + JSON.stringify(ids.scope) + ');',
                'const u = ' + req + '(' + JSON.stringify(ids.state) + ');',
                'const p = ' + req + '(' + JSON.stringify(ids.pagination) + ');',
                'const d = ' + req + '(' + JSON.stringify(ids.loader) + ');',
                'const i = ' + req + '(' + JSON.stringify(ids.react) + ');',
                'const h = ' + req + '(' + JSON.stringify(ids.hooks) + ');',
                'function m(e) {',
                '    let t,n,m,v,x=(0,' + useScope + ')( ' + scopeRef + '),{conversationId:b}=e,C=(0,' + useValue + ')(' + stateRef + ',b),_=(0,' + useValue + ')(' + paginationRef + ',C??b);',
                '    m=()=>{ (0,' + loaderRef + ')(x,C,' + flushRef + '); };',
                '    const observer = new IntersectionObserver(() => m());',
                '    return {scope:x,key:C,page:_,observer:observer};',
                '}',
                exportStatement('m', e.history, exportStyle, l)
            ].join('\n');
        }

        function componentStatements(local, exportName, flushArgument) {
            return [
                'function ' + local + '(props) {',
                '    const ' + l.conversationValue + ' = props.conversationId;',
                '    const ' + l.scopeValue + ' = ' + invoke(useScopeRef, callStyle) + '(' + scopeRef + ');',
                '    const ' + l.keyValue + ' = ' + invoke(useValueRef, callStyle) + '(' + stateRef + ', ' + l.conversationValue + ');',
                '    const ' + l.pageValue + ' = ' + invoke(useValueRef, callStyle) + '(' + paginationRef + ', ' + l.keyValue + ' ?? ' + l.conversationValue + ');',
                '    const ' + l.callbackValue + ' = () => ' + invoke(loaderRef, callStyle) + '(' + l.scopeValue + ', ' + l.keyValue + ', ' + flushArgument + ');',
                '    const observer = new IntersectionObserver(() => ' + l.callbackValue + '());',
                '    return {scope: ' + l.scopeValue + ', key: ' + l.keyValue + ', page: ' + l.pageValue + ', observer: observer};',
                '}',
                exportStatement(local, exportName, exportStyle, l)
            ];
        }
        const lazyMode = lazyImports ? 8 : null;
        return [
            importStatement(l, l.scopeDep, ids.scope, lazyMode),
            importStatement(l, l.stateDep, ids.state),
            importStatement(l, l.paginationDep, ids.pagination, lazyMode),
            importStatement(l, l.loaderDep, ids.loader, lazyMode),
            importStatement(l, l.reactDep, ids.react, lazyImports ? 2 : null),
            importStatement(l, l.hooksDep, ids.hooks),
            ...componentStatements(l.componentFunction, e.history, loaderFlushArgument),
            ...(siblingHistoryExport
                ? componentStatements('PrefetchHistory', 'prefetchHistory', flushRef)
                : [])
        ].join('\n');
    }

    function makeInlineComponentBody(graphNames) {
        const l = graphNames.locals;
        const e = graphNames.exports;
        const ids = graphNames.ids;
        const scopeRef = member(l.scopeDep, e.scope, referenceStyle);
        const stateRef = member(l.stateDep, e.state, referenceStyle);
        const paginationRef = member(l.paginationDep, e.pagination, referenceStyle);
        const loaderRef = member(l.loaderDep, e.loader, referenceStyle);
        const flushRef = member(l.reactDep, e.react, referenceStyle);
        const useScopeRef = member(l.hooksDep, e.hookScope, referenceStyle);
        const useValueRef = member(l.hooksDep, e.hookValue, referenceStyle);
        return [
            'const ' + l.scopeDep + ' = ' + l.factoryRequireArg + '(' + JSON.stringify(ids.scope) + ');',
            'const ' + l.stateDep + ' = ' + l.factoryRequireArg + '(' + JSON.stringify(ids.state) + ');',
            'const ' + l.paginationDep + ' = ' + l.factoryRequireArg + '(' + JSON.stringify(ids.pagination) + ');',
            'const ' + l.loaderDep + ' = ' + l.factoryRequireArg + '(' + JSON.stringify(ids.loader) + ');',
            'const ' + l.reactDep + ' = ' + l.factoryRequireArg + '(' + JSON.stringify(ids.react) + ');',
            'const ' + l.hooksDep + ' = ' + l.factoryRequireArg + '(' + JSON.stringify(ids.hooks) + ');',
            l.factoryRequireArg + '.d(' + l.factoryExportsArg + ', {}, {' + JSON.stringify(e.history) + ': function(props) {',
            '    const conversation = props.conversationId;',
            '    const scope = ' + invoke(useScopeRef, callStyle) + '(' + scopeRef + ');',
            '    const key = ' + invoke(useValueRef, callStyle) + '(' + stateRef + ', conversation);',
            '    const page = ' + invoke(useValueRef, callStyle) + '(' + paginationRef + ', key ?? conversation);',
            '    const nestedBlock = () => { return props; };',
            '    const loadPrevious = () => ' + invoke(loaderRef, callStyle) + '(scope, key, ' + flushRef + ');',
            '    const observer = new IntersectionObserver(() => loadPrevious());',
            '    return {scope: scope, key: key, page: page, observer: observer};',
            '}});'
        ].join('\n');
    }

    function addGraph(graphNames, suffix = '') {
        addFactory(
            graphNames.ids.loader,
            inlineExportTables ? makeInlineLoaderBody(graphNames) : makeLoaderBody(graphNames, suffix)
        );
        addFactory(
            graphNames.ids.history,
            inlineExportTables ? makeInlineComponentBody(graphNames) : makeComponentBody(graphNames)
        );
    }

    addGraph(names);
    if (alternateGraph) addGraph(mergeNames(alternateGraph, names));

    if (decoys) {
        addFactory('unrelated-throwing-factory', [
            'require.__fixtureValues.unrelatedFactoryExecutions++;',
            'throw new Error("An unrelated factory must not be executed.");'
        ].join('\n'));
        addFactory('comment-and-string-decoy', [
            '// chatgpt-conversation-page',
            'const marker = "/conversations/{conversation_id}/messages";',
            'function disconnected(scope, cid, flush) { return marker + " chatgpt-conversation-page"; }',
            'exports.fake = disconnected;'
        ].join('\n'));
        addFactory('disconnected-loader-decoy', [
            'const ' + names.locals.paginationDep + ' = require(' + JSON.stringify(names.ids.pagination) + ');',
            'async function disconnectedPreviousPage(scope, cid, flush) {',
            '    let page = scope.get(' + member(names.locals.paginationDep, names.exports.pagination, referenceStyle) + ', cid);',
            '    if (!page || !page.cursor || !page.oldestMessageId) return null;',
            '    const queryKey = ["chatgpt-conversation-page", cid];',
            '    const endpoint = "/conversations/{conversation_id}/messages";',
            '    return safeGet(endpoint, {queryKey: queryKey});',
            '}',
            'exports.fakePreviousPage = disconnectedPreviousPage;'
        ].join('\n'));
    }

    const scopeReads = [];
    function createScope({key = stateKey, paginationState = pagination} = {}) {
        const scopeNode = {token: values.scopeToken};
        let currentKey = key;
        return {
            scope: values.scopeToken,
            node: scopeNode,
            chain: {get: id => id === values.scopeToken.id ? scopeNode : null},
            get(selector, requestedKey) {
                scopeReads.push({selector, key: requestedKey});
                if (selector === values.stateSelector && requestedKey === chatId) return currentKey;
                if (selector === values.paginationSelector && requestedKey === currentKey) return paginationState;
                return undefined;
            },
            setStateKey(nextKey) { currentKey = nextKey; },
            set() {}, watch() {}, when() {}
        };
    }
    let scope = createScope();
    const entries = [{
        id: 'entry-1',
        turnKey: 'turn-1',
        turn: {
            messageIds: ['message-1', 'message-2'],
            items: [
                {type: 'user-message', messageId: 'message-1', message: 'hello'},
                {type: 'assistant-message', messageId: 'message-2', content: 'hi'}
            ]
        }
    }];
    const historyComponent = requireModule(names.ids.history)[names.exports.history];
    function createScopeHook(targetScope) {
        return {
            memoizedState: scopeStorage === 'memo' ? [targetScope, []] : {current: targetScope},
            next: null
        };
    }
    function createTargetTree({targetEntries = entries, targetScope = scope, targetChatId = chatId} = {}) {
        const targetFiber = {
            return: null, sibling: null, child: null,
            type: historyComponent, elementType: historyComponent,
            memoizedProps: {
                conversationId: targetChatId, entries: targetEntries,
                ref: {current: {scrollToMessage() {}}}
            },
            memoizedState: createScopeHook(targetScope)
        };
        const targetRoot = {return: null, child: targetFiber, sibling: null, stateNode: null};
        targetRoot.stateNode = {current: targetRoot};
        targetFiber.return = targetRoot;
        const targetElement = {};
        Object.defineProperty(targetElement, '__reactFiber$test', {value: targetFiber});
        return {root: targetRoot, fiber: targetFiber, pageElement: targetElement};
    }
    let currentTree = createTargetTree();
    const {root, fiber, pageElement} = currentTree;
    const pageElements = [pageElement];
    const documentStats = {wholePageEnumerations: 0};
    const timerStats = {calls: 0, delays: [], onWait: null};

    values.safeGet = async (endpoint, request) => {
        values.lastRequest = {endpoint, request};
        if (pagination && typeof pagination === 'object') {
            pagination.cursor = null;
            pagination.complete = false;
            pagination.hasLoadedOlderPages = true;
            pagination.isLoading = false;
        }
        entries.unshift({id: 'entry-0', turnKey: 'turn-0', turn: {messageIds: ['message-0'], items: [{type: 'user-message', messageId: 'message-0', message: 'older'}]}});
        return {ok: true};
    };

    const document = {
        documentElement: pageElement,
        querySelectorAll(selector) {
            if (selector === 'link[rel="modulepreload"][href]') return [];
            if (selector === '*') {
                documentStats.wholePageEnumerations++;
                return pageElements;
            }
            return [];
        }
    };
    const assetUrl = 'https://chatgpt.com/cdn/assets/conversation.js';
    const importUrls = [];
    const window = {
        location: {
            href: 'https://chatgpt.com/c/' + routeId,
            origin: 'https://chatgpt.com',
            pathname: '/c/' + routeId
        },
        __reactRouterManifest: {
            routes: {
                conversation: {
                    id: 'conversation', path: '/c/:id',
                    imports: ['/cdn/assets/conversation.js']
                }
            }
        },
        performance: {getEntriesByType: () => []},
        setTimeout(callback, delay) {
            timerStats.calls++;
            timerStats.delays.push(delay);
            if (typeof timerStats.onWait === 'function') {
                timerStats.onWait({callCount: timerStats.calls, delay, callback});
                callback();
                return timerStats.calls;
            }
            return setTimeout(callback, delay);
        }
    };

    function replaceScope(nextScope, targetFiber = currentTree.fiber) {
        scope = nextScope;
        const state = targetFiber.memoizedState.memoizedState;
        if (Array.isArray(state)) state[0] = nextScope;
        else state.current = nextScope;
    }

    function replaceCurrentRoot({targetEntries = entries, targetScope = scope} = {}) {
        const nextTree = createTargetTree({targetEntries, targetScope});
        root.alternate = nextTree.root;
        root.stateNode.current = nextTree.root;
        currentTree = nextTree;
        scope = targetScope;
        return nextTree;
    }

    function addSecondRoot({targetEntries = entries, targetScope = scope, targetChatId = chatId} = {}) {
        const tree = createTargetTree({targetEntries, targetScope, targetChatId});
        pageElements.push(tree.pageElement);
        return tree;
    }

    function addUnrelatedFactory(id = 'growth-unrelated-factory') {
        addFactory(id, 'throw new Error("A source-only factory must not be executed.");');
    }

    function replaceSelectedLoaderFactory() {
        addFactory(names.ids.loader, makeLoaderBody(names, '\n/* selected factory replacement */'));
        delete moduleCache[names.ids.loader];
        delete moduleCache[names.ids.history];
        const replacement = requireModule(names.ids.history)[names.exports.history];
        fiber.type = replacement;
        fiber.elementType = replacement;
    }

    return {
        document, window, chatId, stateKey, scopeReads, factorySet,
        stateSelector: values.stateSelector,
        paginationSelector: values.paginationSelector,
        assetUrl, importUrls, values, scanCounter, moduleTableStats,
        documentStats, timerStats, entries, pagination, root, createScope,
        createScopeHook,
        get scope() { return scope; },
        get fiber() { return currentTree.fiber; },
        get currentTree() { return currentTree; },
        get currentRoot() { return root.stateNode.current; },
        replaceScope, replaceCurrentRoot, addSecondRoot,
        moduleMap, moduleCache, webpackRequire: requireModule,
        addUnrelatedFactory, replaceSelectedLoaderFactory
    };
}

function adapterOptions(fixture, chatId = fixture.chatId) {
    return {
        document: fixture.document,
        window: fixture.window,
        importModule: async url => {
            fixture.importUrls.push(url);
            return {__webpack_require__: fixture.webpackRequire};
        },
        chatId
    };
}

function makeWrappedFlushFixture(wrappedFlushCallback) {
    return makeFixture({
        names: {
            ids: {loader: 'older-page-loader-42', react: 'render-batch-module-17'},
            exports: {loader: 'load-previous-page', react: 'flush-batched-updates'}
        },
        referenceStyle: 'bracket',
        callStyle: 'babel',
        wrappedFlushCallback
    });
}

function installQuietMutationObserver(fixture) {
    fixture.window.MutationObserver = class {
        observe() {}
        takeRecords() { return []; }
        disconnect() {}
    };
}

function configurePendingPageLoad(fixture) {
    fixture.values.safeGet = async (endpoint, request) => {
        fixture.values.lastRequest = {endpoint, request};
        fixture.pagination.isLoading = true;
        return {ok: true};
    };
}

function installTurnListConsumers(fixture) {
    const historyFiber = fixture.fiber;
    const {conversationId, entries} = historyFiber.memoizedProps;
    delete historyFiber.memoizedProps.entries;
    delete historyFiber.memoizedProps.ref;
    const turnListApi = {
        getEntriesInViewport() {}, getRowElement() {}, getEntryGeometry() {},
        measureTurnBeforePaint() {}, scrollToKey() {}
    };
    const consumers = [0, 1].map(() => ({
        return: historyFiber.return, child: null, sibling: null,
        memoizedProps: {conversationId, entries, turnListApi}
    }));
    historyFiber.sibling = consumers[0];
    consumers[0].sibling = consumers[1];
    return {turnListApi, consumers};
}

function olderEntry(id = 'entry-0', messageId = 'message-0') {
    return {
        id,
        turnKey: 'turn-0',
        turn: {
            messageIds: [messageId],
            items: [{type: 'user-message', messageId, message: 'older'}]
        }
    };
}

async function assertReadableAdapter(fixture) {
    const core = loadCore(fixture);
    const adapter = await core.createNativeAdapter(adapterOptions(fixture));
    const snapshot = adapter.readSnapshot();

    assert.equal(snapshot.chatId, fixture.chatId);
    assert.equal(snapshot.entries.length, 1);
    assert.equal(snapshot.entries[0].userText, 'hello');
    assert.equal(snapshot.entries[0].assistantText, 'hi');
    assert.equal(snapshot.pagination.available, true);
    assert.equal(snapshot.pagination.canLoadPrevious, true);
    assert.deepEqual(fixture.importUrls, [fixture.assetUrl]);
    assert.equal(fixture.scopeReads[0].selector, fixture.stateSelector);
    assert.equal(fixture.scopeReads[0].key, fixture.chatId);
    assert.equal(fixture.scopeReads[1].selector, fixture.paginationSelector);
    assert.equal(fixture.scopeReads[1].key, fixture.stateKey);
    assert.equal(fixture.values.loadCalls, 0);
    adapter.dispose();
}

test('discovers the current-style graph through source-linked exports', async () => {
    await assertReadableAdapter(makeFixture());
});

test('reads and loads native history with duplicated turn-list consumers and a separate AppScope fiber', async () => {
    const fixture = makeFixture();
    installTurnListConsumers(fixture);
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    const before = adapter.readSnapshot();
    assert.equal(before.chatId, fixture.chatId);
    assert.equal(before.entries.length, 1);
    assert.equal(before.entries[0].userText, 'hello');
    assert.equal(before.entries[0].assistantText, 'hi');
    assert.equal(before.pagination.canLoadPrevious, true);

    const after = await adapter.loadPreviousPage();
    assert.equal(fixture.values.loadCalls, 1);
    assert.equal(fixture.values.flushCalls, 1);
    assert.equal(fixture.values.lastRequest.endpoint, '/conversations/{conversation_id}/messages');
    assert.equal(after.entries.length, 2);
    assert.equal(after.entries[0].messageId, 'message-0');
    assert.equal(after.pagination.complete, true);
    adapter.dispose();
});

test('reads and loads native history from a memoized AppScope tuple during pagination polling', async () => {
    const fixture = makeFixture({scopeStorage: 'memo'});
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    const before = adapter.readSnapshot();
    assert.equal(before.entries.length, 1);
    assert.equal(before.entries[0].userText, 'hello');
    assert.equal(before.pagination.canLoadPrevious, true);

    configurePendingPageLoad(fixture);
    fixture.timerStats.onWait = ({callCount}) => {
        if (callCount !== 3) return;
        fixture.entries.unshift(olderEntry('entry-memo', 'message-memo'));
        fixture.pagination.cursor = 'cursor-memo';
        fixture.pagination.isLoading = false;
    };

    const after = await adapter.loadPreviousPage();

    assert.equal(fixture.values.loadCalls, 1);
    assert.equal(fixture.timerStats.calls, 3);
    assert.deepEqual(fixture.timerStats.delays, [250, 250, 250]);
    assert.equal(after.entries.length, 2);
    assert.equal(after.entries[0].messageId, 'message-memo');
    assert.equal(after.pagination.cursor, 'cursor-memo');
    adapter.dispose();
});

test('rejects conflicting turn-list consumers after the native adapter connects', async () => {
    const fixture = makeFixture();
    const {consumers, turnListApi} = installTurnListConsumers(fixture);
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    consumers[1].memoizedProps.entries = fixture.entries.slice();
    assert.throws(
        () => adapter.readSnapshot(),
        error => error.code === 'AMBIGUOUS_ACTIVE_CONVERSATION'
    );
    consumers[1].memoizedProps.entries = fixture.entries;
    consumers[1].memoizedProps.turnListApi = {...turnListApi};
    assert.throws(
        () => adapter.readSnapshot(),
        error => error.code === 'AMBIGUOUS_ACTIVE_CONVERSATION'
    );
    consumers[1].memoizedProps.turnListApi = turnListApi;
    assert.equal(adapter.readSnapshot().entries.length, 1);
    adapter.dispose();
});

test('discovers legacy module IDs without depending on MrG or fixed export letters', async () => {
    await assertReadableAdapter(makeFixture({
        names: {
            ids: {state: 'MrG'},
            exports: {scope: 'token', state: 'selector', pagination: 'pageSelector', loader: 'previousPage', history: 'history'}
        },
        exportStyle: 'namespace'
    }));
});

test('discovers renamed graphs through minified comma declarators and loads a page with native bindings', async () => {
    const fixture = makeFixture({
        realShape: true,
        names: {
            ids: {
                scope: 'bundle-token-91', state: 'select-42', pagination: 'cache-pages-3',
                loader: 'fetch-previous-81', react: 'dom-sync-7',
                hooks: 'hook-runtime-55', history: 'conversation-view-99'
            },
            exports: {
                scope: '$scopeToken', state: 'state/selector', pagination: 'pages.selector',
                loader: 'go-back', react: 'sync.now', hookScope: 's',
                hookValue: 'v', history: 'native-view'
            },
            locals: {
                scopeToken: 't0', stateSelector: 's0', paginationSelector: 'p0',
                flushSync: 'f0', hookScope: 'h0', hookValue: 'h1',
                loaderFunction: 'l0', componentFunction: 'c0',
                scopeDep: 'd0', stateDep: 'd1', paginationDep: 'd2',
                loaderDep: 'd3', reactDep: 'd4', hooksDep: 'd5',
                scopeValue: 'scopeResult', keyValue: 'stateKeyResult',
                pageValue: 'pageResult', conversationValue: 'cidResult',
                callbackValue: 'callbackResult', factoryModuleArg: 'e', factoryExportsArg: 't', factoryRequireArg: 'n',
                loaderScopeArg: 'e', loaderCidArg: 't', loaderFlushArg: 'a'
            }
        },
        referenceStyle: 'bracket',
        callStyle: 'babel',
        exportStyle: 'namespace'
    });
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    const before = adapter.readSnapshot();
    assert.equal(before.entries.length, 1);
    assert.equal(before.pagination.canLoadPrevious, true);
    const after = await adapter.loadPreviousPage();
    assert.equal(fixture.values.loadCalls, 1);
    assert.equal(fixture.values.flushCalls, 1);
    assert.equal(fixture.values.lastRequest.endpoint, '/conversations/{conversation_id}/messages');
    assert.equal(fixture.values.lastRequest.request.queryKey[0], 'chatgpt-conversation-page');
    assert.equal(after.entries.length, 2);
    assert.equal(after.pagination.complete, true);
    assert.ok(fixture.scopeReads.some(read => read.selector === fixture.paginationSelector && read.key === fixture.stateKey));
    adapter.dispose();
});

test('discovers the renamed React export inside the loader callback wrapper', async () => {
    const fixture = makeWrappedFlushFixture('valid');
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    const before = adapter.readSnapshot();
    assert.equal(before.entries.length, 1);
    assert.equal(before.pagination.canLoadPrevious, true);

    const after = await adapter.loadPreviousPage();
    assert.equal(fixture.values.loadCalls, 1);
    assert.equal(fixture.values.flushCalls, 1);
    assert.equal(fixture.values.lastRequest.endpoint, '/conversations/{conversation_id}/messages');
    assert.equal(after.entries.length, 2);
    assert.equal(after.pagination.complete, true);
    adapter.dispose();
});

test('loads through lazy webpack namespaces and either equivalent history component export', async () => {
    const fixture = makeFixture({
        lazyImports: true,
        siblingHistoryExport: true,
        wrappedFlushCallback: 'valid',
        callStyle: 'babel',
        exportStyle: 'namespace',
        scopeStorage: 'memo'
    });
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    assert.equal(adapter.readSnapshot().pagination.canLoadPrevious, true);

    const {prefetchHistory} = fixture.webpackRequire(BASE_NAMES.ids.history);
    fixture.fiber.type = prefetchHistory;
    fixture.fiber.elementType = prefetchHistory;
    assert.equal(adapter.readSnapshot().pagination.canLoadPrevious, true);

    const after = await adapter.loadPreviousPage();
    assert.equal(after.entries.length, 2);
    assert.equal(after.pagination.complete, true);
    assert.equal(fixture.values.loadCalls, 1);
    assert.equal(fixture.values.flushCalls, 1);
    adapter.dispose();
});

test('rejects a shadowed imported flush member inside the wrapper callback', async () => {
    const fixture = makeWrappedFlushFixture('shadow-only');
    await assert.rejects(
        loadCore(fixture).createNativeAdapter(adapterOptions(fixture)),
        error => error.code === 'NATIVE_MODULE_SOURCE_UNSUPPORTED'
    );
    assert.equal(fixture.values.loadCalls, 0);
});

test('rejects distinct imported callback candidates inside the wrapper callback', async () => {
    const fixture = makeWrappedFlushFixture('multiple');
    await assert.rejects(
        loadCore(fixture).createNativeAdapter(adapterOptions(fixture)),
        error => error.code === 'NATIVE_MODULE_SOURCE_UNSUPPORTED'
    );
    assert.equal(fixture.values.loadCalls, 0);
});

test('discovers inline webpack export values without mistaking nested callbacks for exports', async () => {
    const names = {
        ids: {
            scope: 'scope-runtime-87', state: 'conversation-state-42',
            pagination: 'page-state-33', loader: 'older-page-61',
            react: 'sync-runtime-24', hooks: 'hooks-runtime-58', history: 'history-view-19'
        },
        exports: {
            scope: 'scope/token', state: 'state/selector', pagination: 'pages/selector',
            account: 'account/selector', loader: 'load/older-page', react: 'flush/sync',
            hookScope: 'use/scope', hookValue: 'use/value', history: 'history/view'
        }
    };
    const fixture = makeFixture({
        names,
        inlineExportTables: true,
        referenceStyle: 'bracket',
        callStyle: 'babel',
        exportStyle: 'namespace'
    });
    const core = loadCore(fixture);
    const adapter = await core.createNativeAdapter(adapterOptions(fixture));
    const before = adapter.readSnapshot();
    assert.equal(before.chatId, fixture.chatId);
    assert.equal(before.entries.length, 1);
    assert.equal(before.pagination.canLoadPrevious, true);

    const after = await adapter.loadPreviousPage();
    assert.equal(fixture.values.loadCalls, 1);
    assert.equal(fixture.values.flushCalls, 1);
    assert.equal(fixture.values.lastRequest.endpoint, '/conversations/{conversation_id}/messages');
    assert.equal(after.entries.length, 2);
    assert.equal(after.pagination.complete, true);

    const loaderExport = Object.getOwnPropertyDescriptor(
        fixture.webpackRequire(names.ids.loader), names.exports.loader
    );
    const scopeExport = Object.getOwnPropertyDescriptor(
        fixture.webpackRequire(names.ids.scope), names.exports.scope
    );
    assert.equal(typeof loaderExport.value, 'function');
    assert.equal(loaderExport.get, undefined);
    assert.equal(typeof scopeExport.get, 'function');
    adapter.dispose();
});

test('resolves indexed native DIL content while retaining plain text and its suffix', async () => {
    const fixture = makeFixture();
    const sourceMessageId = 'assistant-dil-source-42';
    const assistantItem = fixture.entries[0].turn.items.find(item =>
        item.type === 'assistant-message'
    );
    const marker = `::chatgpt-content-reference{index="1" source_message_id="${sourceMessageId}"}`;
    const fallbackMarkdown = 'The complete unmounted assistant body.';
    assistantItem.messageId = sourceMessageId;
    fixture.entries[0].turn.messageIds = [
        'message-1', 'plain-assistant-message', sourceMessageId
    ];
    assistantItem.content = `Visible prefix ${marker}\nTask paused`;
    assistantItem.contentReferences = [
        {
            type: 'dil', source_message_id: 'decoy-source',
            source_message_status: 'finished_successfully',
            model_dil_v2: {fallbackMarkdown: 'Wrong reference body.'}
        },
        {
            type: 'dil', source_message_id: sourceMessageId,
            source_message_status: 'finished_successfully',
            model_dil_v2: {fallbackMarkdown},
            code: 'throw new Error("DIL code must not be evaluated.")'
        }
    ];
    fixture.entries[0].turn.items.splice(1, 0, {
        type: 'assistant-message', messageId: 'plain-assistant-message',
        content: 'Plain streamed assistant text.'
    });

    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    const entry = adapter.readSnapshot().entries[0];
    assert.ok(entry.assistantText.includes('Plain streamed assistant text.'));
    assert.ok(entry.assistantText.includes(`${fallbackMarkdown}\nTask paused`));
    assert.ok(entry.assistantText.includes('Visible prefix'));
    assert.equal(entry.assistantText.includes('Wrong reference body.'), false);
    assert.equal(entry.assistantTextSource, 'native-complete');
    assert.deepEqual(Array.from(entry.assistantTextSourceMessageIds), [sourceMessageId]);
    assert.deepEqual(Array.from(entry.assistantTextUnresolvedReferenceMessageIds), []);
    adapter.dispose();
});

test('leaves invalid or mismatched native DIL references untouched', async () => {
    const fixture = makeFixture();
    const assistantItem = fixture.entries[0].turn.items.find(item =>
        item.type === 'assistant-message'
    );
    const markers = [
        '::chatgpt-content-reference{index="0" source_message_id="wrong-type"}',
        '::chatgpt-content-reference{index="1" source_message_id="source-mismatch"}',
        '::chatgpt-content-reference{index="2" source_message_id="wrong-status"}',
        '::chatgpt-content-reference{index="5" source_message_id="wrong-index"}'
    ];
    assistantItem.content = markers.join('\n');
    delete assistantItem.messageId;
    assistantItem.contentReferences = [
        {
            type: 'citation', source_message_id: 'wrong-type',
            source_message_status: 'finished_successfully',
            model_dil_v2: {fallbackMarkdown: 'Must not replace wrong-type marker.'}
        },
        {
            type: 'dil', source_message_id: 'different-source',
            source_message_status: 'finished_successfully',
            model_dil_v2: {fallbackMarkdown: 'Must not replace mismatched-source marker.'}
        },
        {
            type: 'dil', source_message_id: 'wrong-status',
            source_message_status: 'in_progress',
            model_dil_v2: {fallbackMarkdown: 'Must not replace wrong-status marker.'}
        }
    ].map(reference => ({
        ...reference,
        code: 'throw new Error("DIL code must not be evaluated.")'
    }));

    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    const entry = adapter.readSnapshot().entries[0];
    for (const marker of markers) assert.ok(entry.assistantText.includes(marker));
    assert.equal(entry.assistantText.includes('Must not replace'), false);
    assert.equal(entry.assistantTextSource, 'native-reference');
    assert.deepEqual(Array.from(entry.assistantTextSourceMessageIds), []);
    assert.deepEqual(Array.from(entry.assistantTextUnresolvedReferenceMessageIds), [
        'wrong-type', 'source-mismatch', 'wrong-status', 'wrong-index'
    ]);
    adapter.dispose();
});

test('ignores comment, string, and disconnected-loader decoys without requiring unrelated factories', async () => {
    const fixture = makeFixture({decoys: true});
    await assertReadableAdapter(fixture);
    assert.equal(fixture.values.unrelatedFactoryExecutions, 0);
});

test('reports a missing required selector export explicitly', async () => {
    const fixture = makeFixture({missingExport: 'state'});
    const core = loadCore(fixture);
    await assert.rejects(
        core.createNativeAdapter(adapterOptions(fixture)),
        error => error.code === 'NATIVE_MODULE_EXPORT_SHAPE_UNKNOWN'
    );
});

test('reports an invalid required selector export explicitly', async () => {
    const fixture = makeFixture({invalidStateSelector: true});
    const core = loadCore(fixture);
    await assert.rejects(
        core.createNativeAdapter(adapterOptions(fixture)),
        error => error.code === 'NATIVE_MODULE_EXPORT_SHAPE_UNKNOWN'
    );
});

test('allows a valid graph when pagination state has not been initialized', async () => {
    const fixture = makeFixture({pagination: null});
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    const snapshot = adapter.readSnapshot();
    assert.equal(snapshot.pagination.available, false);
    assert.equal(snapshot.pagination.complete, false);
    assert.equal(snapshot.pagination.canLoadPrevious, false);
    adapter.dispose();
});

test('treats a null cursor with older pages loaded as pagination exhaustion', async () => {
    const fixture = makeFixture({
        pagination: {
            complete: false, cursor: null, hasLoadedOlderPages: true,
            hasError: false, isLoading: false
        }
    });
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    const {pagination} = adapter.readSnapshot();
    assert.equal(pagination.available, true);
    assert.equal(pagination.complete, true);
    assert.equal(pagination.cursor, null);
    assert.equal(pagination.canLoadPrevious, false);
    adapter.dispose();
});

test('fails explicitly when two valid graphs are present without loading either', async () => {
    const fixture = makeFixture({
        alternateGraph: {
            ids: {loader: 'second-loader', history: 'second-history'},
            exports: {loader: 'loadOlder', history: 'NativeHistoryTwo'},
            locals: {loaderFunction: 'fetchAnotherPage', componentFunction: 'SecondHistoryComponent'}
        }
    });
    const core = loadCore(fixture);
    await assert.rejects(
        core.createNativeAdapter(adapterOptions(fixture)),
        error => error.code === 'NATIVE_MODULE_DISCOVERY_AMBIGUOUS'
    );
    assert.equal(fixture.values.loadCalls, 0);
});

test('reuses discovery without rescanning unchanged factories', async () => {
    const fixture = makeFixture();
    const core = loadCore(fixture);
    const first = await core.createNativeAdapter(adapterOptions(fixture));
    const scanned = fixture.scanCounter.count;
    assert.ok(scanned > 0, 'initial discovery should inspect factory source');
    const second = await core.createNativeAdapter(adapterOptions(fixture));
    assert.equal(fixture.scanCounter.count, scanned);
    assert.equal(second.readSnapshot().chatId, fixture.chatId);
    first.dispose();
    second.dispose();
});

test('invalidates discovery when the module table grows', async () => {
    const fixture = makeFixture();
    const core = loadCore(fixture);
    const first = await core.createNativeAdapter(adapterOptions(fixture));
    const scanned = fixture.scanCounter.count;
    fixture.addUnrelatedFactory();
    const second = await core.createNativeAdapter(adapterOptions(fixture));
    assert.ok(fixture.scanCounter.count > scanned);
    assert.equal(second.readSnapshot().chatId, fixture.chatId);
    first.dispose();
    second.dispose();
});

test('invalidates discovery when a selected factory is replaced at the same module count', async () => {
    const fixture = makeFixture();
    const core = loadCore(fixture);
    const first = await core.createNativeAdapter(adapterOptions(fixture));
    const scanned = fixture.scanCounter.count;
    fixture.replaceSelectedLoaderFactory();
    const second = await core.createNativeAdapter(adapterOptions(fixture));
    assert.ok(fixture.scanCounter.count > scanned);
    assert.equal(second.readSnapshot().chatId, fixture.chatId);
    first.dispose();
    second.dispose();
});

test('rejects an adapter when the requested conversation ID differs from the route', async () => {
    const fixture = makeFixture();
    const core = loadCore(fixture);
    await assert.rejects(
        core.createNativeAdapter(adapterOptions(fixture, 'another-chat')),
        error => error.code === 'STALE_NATIVE_ADAPTER'
    );
});

test('rejects another target added to the same Fiber root without a DOM mutation', async () => {
    const fixture = makeFixture();
    installQuietMutationObserver(fixture);
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    const first = fixture.fiber;
    first.sibling = {
        return: fixture.currentRoot, child: null, sibling: null,
        type: first.type, elementType: first.elementType,
        memoizedProps: {...first.memoizedProps},
        memoizedState: {memoizedState: {current: fixture.createScope()}, next: null}
    };

    assert.throws(() => adapter.readSnapshot(), error => error.code === 'AMBIGUOUS_ACTIVE_CONVERSATION');
    first.sibling = null;
    assert.equal(adapter.readSnapshot().chatId, fixture.chatId);
    adapter.dispose();
});

test('rejects another AppScope added to the same Fiber root for ref and memo storage', async t => {
    for (const scopeStorage of ['ref', 'memo']) {
        await t.test(scopeStorage, async () => {
            const fixture = makeFixture({scopeStorage});
            installQuietMutationObserver(fixture);
            const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
            const first = fixture.fiber;
            first.sibling = {
                return: fixture.currentRoot, child: null, sibling: null,
                type: first.type, elementType: first.elementType,
                memoizedProps: {conversationId: fixture.chatId},
                memoizedState: fixture.createScopeHook(fixture.createScope())
            };

            assert.throws(() => adapter.readSnapshot(), error => error.code === 'AMBIGUOUS_APP_SCOPE_BINDING');
            first.sibling = null;
            assert.equal(adapter.readSnapshot().chatId, fixture.chatId);
            adapter.dispose();
        });
    }
});

test('rejects an invalid AppScope wrapper in memoized storage', async () => {
    const fixture = makeFixture({scopeStorage: 'memo'});
    fixture.fiber.memoizedState.memoizedState[0].scope = {};

    await assert.rejects(
        loadCore(fixture).createNativeAdapter(adapterOptions(fixture)),
        error => error.code === 'APP_SCOPE_BINDING_UNAVAILABLE'
    );
});

test('detects a new Fiber root attached to an existing DOM element without a DOM mutation', async () => {
    const fixture = makeFixture();
    installQuietMutationObserver(fixture);
    const existingElement = {};
    const querySelectorAll = fixture.document.querySelectorAll;
    fixture.document.querySelectorAll = selector => {
        const elements = querySelectorAll(selector);
        return selector === '*' ? [...elements, existingElement] : elements;
    };
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    const first = fixture.fiber;
    const root = {return: null, child: null, sibling: null, stateNode: null};
    root.stateNode = {current: root};
    root.child = {
        return: root, child: null, sibling: null,
        type: first.type, elementType: first.elementType,
        memoizedProps: {...first.memoizedProps},
        memoizedState: {memoizedState: {current: fixture.createScope()}, next: null}
    };
    Object.defineProperty(existingElement, '__reactFiber$late', {value: root.child, configurable: true});

    assert.throws(() => adapter.readSnapshot(), error => error.code === 'AMBIGUOUS_ACTIVE_CONVERSATION');
    delete existingElement.__reactFiber$late;
    assert.equal(adapter.readSnapshot().chatId, fixture.chatId);
    adapter.dispose();
});

test('reuses an unchanged root during pagination polling and returns the updated entries and cursor', async () => {
    const fixture = makeFixture();
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    const enumerationsBeforeLoad = fixture.documentStats.wholePageEnumerations;
    configurePendingPageLoad(fixture);
    fixture.timerStats.onWait = ({callCount}) => {
        if (callCount !== 6) return;
        fixture.entries.unshift(olderEntry());
        fixture.pagination.cursor = 'cursor-2';
        fixture.pagination.isLoading = false;
    };

    const snapshot = await adapter.loadPreviousPage();

    assert.equal(fixture.timerStats.calls, 6);
    assert.deepEqual(fixture.timerStats.delays, Array(6).fill(250));
    const enumerationDelta = fixture.documentStats.wholePageEnumerations - enumerationsBeforeLoad;
    assert.ok(
        enumerationDelta <= 3,
        `unchanged-root polling should not enumerate the whole page once per wait round ` +
        `(actual ${enumerationDelta} enumerations over ${fixture.timerStats.calls} rounds)`
    );
    assert.equal(snapshot.entries.length, 2);
    assert.equal(snapshot.entries[0].userText, 'older');
    assert.equal(snapshot.pagination.cursor, 'cursor-2');
    adapter.dispose();
});

test('rejects pagination polling when the conversation route changes', async () => {
    const fixture = makeFixture();
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    configurePendingPageLoad(fixture);
    fixture.timerStats.onWait = () => {
        fixture.window.location.pathname = '/c/another-chat';
    };

    await assert.rejects(
        adapter.loadPreviousPage(),
        error => error.code === 'STALE_NATIVE_ADAPTER'
    );
    adapter.dispose();
});

test('rejects pagination polling after the adapter is disposed', async () => {
    const fixture = makeFixture();
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    configurePendingPageLoad(fixture);
    fixture.timerStats.onWait = () => adapter.dispose();

    await assert.rejects(
        adapter.loadPreviousPage(),
        error => error.code === 'ADAPTER_DISPOSED'
    );
});

test('re-resolves a new React root during pagination polling when its scope is unchanged', async () => {
    const fixture = makeFixture();
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    const replacementEntries = fixture.entries.slice();
    let replacementTree;
    configurePendingPageLoad(fixture);
    fixture.timerStats.onWait = ({callCount}) => {
        if (callCount === 1) {
            replacementTree = fixture.replaceCurrentRoot({targetEntries: replacementEntries});
        }
        if (callCount === 3) {
            replacementEntries.unshift(olderEntry('entry-new-root', 'message-new-root'));
            fixture.pagination.cursor = 'cursor-new-root';
            fixture.pagination.isLoading = false;
        }
    };

    const snapshot = await adapter.loadPreviousPage();

    assert.notEqual(fixture.currentRoot, fixture.root);
    assert.equal(replacementTree, fixture.currentTree);
    assert.equal(snapshot.entries.length, 2);
    assert.equal(snapshot.entries[0].messageId, 'message-new-root');
    assert.equal(snapshot.pagination.cursor, 'cursor-new-root');
    adapter.dispose();
});

test('rejects pagination polling when the active ref or memo AppScope wrapper is replaced', async t => {
    for (const scopeStorage of ['ref', 'memo']) {
        await t.test(scopeStorage, async () => {
            const fixture = makeFixture({scopeStorage});
            const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
            configurePendingPageLoad(fixture);
            fixture.timerStats.onWait = () => {
                fixture.replaceScope(fixture.createScope({
                    key: 'replacement-state-key',
                    paginationState: {...fixture.pagination}
                }));
            };

            await assert.rejects(
                adapter.loadPreviousPage(),
                error => error.code === 'STALE_NATIVE_ADAPTER'
            );
            adapter.dispose();
        });
    }
});

test('rejects pagination polling when the conversation state key changes in the same scope', async () => {
    const fixture = makeFixture();
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    configurePendingPageLoad(fixture);
    fixture.timerStats.onWait = () => fixture.scope.setStateKey('replacement-state-key');

    await assert.rejects(
        adapter.loadPreviousPage(),
        error => error.code === 'STALE_NATIVE_ADAPTER'
    );
    adapter.dispose();
});

test('rejects a newly ambiguous native target when pagination finishes', async () => {
    const fixture = makeFixture();
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    configurePendingPageLoad(fixture);
    fixture.timerStats.onWait = ({callCount}) => {
        if (callCount !== 4) return;
        fixture.entries.unshift(olderEntry());
        fixture.pagination.cursor = 'cursor-2';
        fixture.pagination.isLoading = false;
        fixture.addSecondRoot();
    };

    await assert.rejects(
        adapter.loadPreviousPage(),
        error => error.code === 'AMBIGUOUS_ACTIVE_CONVERSATION'
    );
    adapter.dispose();
});

test('still rejects a completed pagination request that made no progress', async () => {
    const fixture = makeFixture();
    const adapter = await loadCore(fixture).createNativeAdapter(adapterOptions(fixture));
    configurePendingPageLoad(fixture);
    fixture.timerStats.onWait = ({callCount}) => {
        if (callCount === 2) fixture.pagination.isLoading = false;
    };

    await assert.rejects(
        adapter.loadPreviousPage(),
        error => error.code === 'NATIVE_PAGE_NO_PROGRESS'
    );
    adapter.dispose();
});
