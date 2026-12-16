/**
 *  JavascriptBabelFragment
 *  Write JSX code and execute it in Codestrates
 *
 *  Copyright 2024 Janus B. Kristensen, CAVI,
 *  Center for Advanced Visualization and Interaction, Aarhus University
 *
 *  Licensed under the Apache License, Version 2.0 (the "License");
 *  you may not use this file except in compliance with the License.
 *  You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0

 *  Unless required by applicable law or agreed to in writing, software
 *  distributed under the License is distributed on an "AS IS" BASIS,
 *  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *  See the License for the specific language governing permissions and
 *  limitations under the License.
**/

/* global webstrate, Fragment, wpm, Babel, AutoDOMCache */

wpm.onRemoved(() => {
    JavascriptBabelFragment.importMapObserver?.disconnect();
    Fragment.unRegisterFragmentType(JavascriptBabelFragment);
});

function fragmentPerformanceNow() {
    return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
}

/**
 * A fragment containing Javascript code enhanced by Babel.
 *
 * Supports auto - executes require() on load.
 * @extends Fragments.Fragment
 * @hideconstructor
 * @memberof Fragments
 */
class JavascriptBabelFragment extends Fragment {
    constructor(html) {
        super(html);
        this.shared = null;
        this.evaluations = new Map();
        this.lastRaw = this.raw;
        this.lastUnique = this.isUniqueModules();
        this.registerOnFragmentChangedHandler(() => this.checkSource());
        this.registerOnFragmentUnloadedHandler(() => this.invalidateModule());
    }

    // Sharing is local to this fragment. Fresh importers can use singletons.
    isUniqueModules() {
        return !this.element.hasAttribute("module") || this.element.getAttribute("module") === "false";
    }

    checkSource() {
        const unique = this.isUniqueModules();
        const raw = this.raw;
        if (raw !== this.lastRaw || unique !== this.lastUnique) {
            this.lastRaw = raw;
            this.lastUnique = unique;
            this.invalidateModule();
        }
    }

    invalidateModule(visited = new Set()) {
        if (visited.has(this)) return;
        visited.add(this);
        this.discard(this.shared);
        JavascriptBabelFragment.metrics.invalidations++;
        const parents = JavascriptBabelFragment.reverseDependencies.get(this);
        if (parents) {
            for (const parent of [...parents]) parent.invalidateModule(visited);
        }
    }

    discard(record) {
        if (!record || record !== this.shared) return;
        this.shared = null;
        this.currentModule = null;
        for (const [dependency, remove] of record.dependencies) {
            JavascriptBabelFragment.reverseDependencies.get(dependency).delete(this);
            remove?.();
        }
        record.dependencies.clear();
    }

    // Fresh intermediates have no cache of their own. Attribute their imports
    // to the nearest shared ancestor, including while it is still evaluating.
    static track(owner, dependency) {
        if (!owner || owner.fragment.shared !== owner || owner.dependencies.has(dependency)) return;
        let parents = this.reverseDependencies.get(dependency);
        if (!parents) {
            parents = new Set();
            this.reverseDependencies.set(dependency, parents);
        }
        parents.add(owner.fragment);
        let remove;
        if (!(dependency instanceof JavascriptBabelFragment)) {
            const invalidate = () => owner.fragment.invalidateModule();
            const change = dependency.registerOnFragmentChangedHandler?.(invalidate);
            const unload = dependency.registerOnFragmentUnloadedHandler?.(invalidate);
            remove = () => {
                change?.delete();
                unload?.delete();
            };
        }
        owner.dependencies.set(dependency, remove);
        this.metrics.dependencyEdges++;
    }

    // Called only by transformed static imports. import.meta.url identifies
    // the evaluation without adding another binding to the user's module.
    requireFragment(selector, url) {
        const parent = this.evaluations.get(url);
        if (!parent) throw new Error("Missing fragment evaluation context");
        const dependency = Fragment.one(selector);
        if (!dependency) throw new Error("Couldn't find fragment");
        if (dependency instanceof JavascriptBabelFragment) dependency.checkSource();
        if (JavascriptBabelFragment.invalidateDependents) {
            JavascriptBabelFragment.track(parent.owner, dependency);
        }
        if (!(dependency instanceof JavascriptBabelFragment)) return dependency.require();
        return dependency.load(parent, parent.tree);
    }

    /**
     * With module (except module="false"), reuse the evaluated namespace.
     * forceReload replaces only this evaluation. forceReloadTree also refreshes
     * Babel imports, sharing each module once per traversal.
     * @param {Object} [options] Reload options.
     * @param {boolean} [options.forceReload=false] Reevaluate this fragment.
     * @param {boolean} [options.forceReloadTree=false] Also reload its Babel dependencies.
     * @returns {Promise<Object>}
     */
    async require(options = {}) {
        JavascriptBabelFragment.observeImportMaps();
        this.checkSource();
        const tree = options?.forceReloadTree === true ? new Map() : null;
        const force = tree !== null || options?.forceReload === true;
        if (force) {
            JavascriptBabelFragment.metrics.forceReloads++;
            this.invalidateModule();
        }
        return this.load(null, tree);
    }

    async load(parent, tree) {
        const metrics = JavascriptBabelFragment.metrics;
        metrics.requireCalls++;
        const unique = this.isUniqueModules();
        let record = unique ? null : tree ? tree.get(this) : this.shared;

        // An ancestry check catches recursive fresh loads. Following pending
        // awaits also catches cycles between independently started shared roots.
        const path = parent ? parent.path : [];
        const cycle = path.includes(this);
        let waiting = record;
        const chain = [];
        while (waiting && waiting !== parent) {
            chain.push(waiting.fragment);
            waiting = waiting.waiting;
        }
        if (cycle || (parent && waiting === parent)) {
            const fragments = cycle ? [...path, this] : [parent.fragment, ...chain, parent.fragment];
            throw new Error("Circular fragment import: " + fragments.map(fragment =>
                fragment.element.id ? "#" + fragment.element.id : fragment.uuid
            ).join(" -> "));
        }

        if (record) {
            if (record.done) metrics.moduleCacheHits++;
            else metrics.inFlightJoins++;
        } else {
            record = {
                fragment: this, tree, path: [...path, this], waiting: null,
                dependencies: new Map(), done: false
            };
            record.owner = unique ? parent?.owner : record;
            if (!unique) {
                this.discard(this.shared);
                this.shared = record;
                tree?.set(this, record);
            }
            record.promise = this.evaluate(record, this.raw);
        }
        if (parent) parent.waiting = record;
        try {
            return await record.promise;
        } finally {
            if (parent) parent.waiting = null;
        }
    }

    async evaluate(record, raw) {
        let url;
        try {
            const processedCode = await JavascriptBabelFragment.compile(this, raw);
            const selector = 'code-fragment[transient-fragment-uuid="' + this.uuid + '"]';
            const prefix = "let fragmentSelfReference = Fragment.one(" + JSON.stringify(selector) + ");";
            const marker = "\n/*codestrates-module:" + (++JavascriptBabelFragment.sequence) + "*/";
            url = "data:text/javascript," + encodeURIComponent(prefix + processedCode + marker);
            this.evaluations.set(url, record);
            const start = fragmentPerformanceNow();
            JavascriptBabelFragment.metrics.moduleEvaluations++;
            try {
                const output = await import(url);
                if (this.shared === record && this.raw === raw) this.currentModule = output;
                return output;
            } finally {
                JavascriptBabelFragment.metrics.dynamicImportTime += fragmentPerformanceNow() - start;
            }
        } catch (error) {
            this.discard(record);
            throw error;
        } finally {
            if (url) this.evaluations.delete(url);
            record.done = true;
            record.path = null;
            record.tree = null;
        }
    }

    static async compile(fragment, raw) {
        const pipeline = JavascriptBabelFragment.pipelineSignature();
        const compilationKey = pipeline + "\u0000" + raw;
        if (JavascriptBabelFragment.pendingCompilations.has(compilationKey)) {
            JavascriptBabelFragment.metrics.compilationJoins += 1;
            return JavascriptBabelFragment.pendingCompilations.get(compilationKey);
        }

        const compilation = (async () => {
            let processedCode = null;
            const cache = typeof AutoDOMCache !== "undefined" && AutoDOMCache.supportsVariants ? AutoDOMCache : null;
            if (cache) {
                try {
                    processedCode = await cache.get(fragment, {variant: pipeline, source: raw});
                    if (processedCode != null) JavascriptBabelFragment.metrics.transformCacheHits++;
                } catch {
                    // Storage is optional, including in restricted frames.
                }
            }

            if (processedCode == null) {
                const start = fragmentPerformanceNow();
                const compiled = Babel.transform(raw, {
                    presets: ["react"],
                    ast: false,
                    code: true,
                    plugins: [JavascriptBabelFragment.fragmentImportsPlugin]
                });
                JavascriptBabelFragment.metrics.babelTransforms += 1;
                JavascriptBabelFragment.metrics.babelTime += fragmentPerformanceNow() - start;
                processedCode = compiled.code;

                if (cache) {
                    // Persistence is best-effort and should not delay execution.
                    cache.set(fragment, processedCode, {variant: pipeline, source: raw}).catch(() => {});
                }
            }
            return processedCode;
        })();

        JavascriptBabelFragment.pendingCompilations.set(compilationKey, compilation);
        try {
            return await compilation;
        } finally {
            if (JavascriptBabelFragment.pendingCompilations.get(compilationKey) === compilation) {
                JavascriptBabelFragment.pendingCompilations.delete(compilationKey);
            }
        }
    }

    static pipelineSignature() {
        return "js-babel:v3|babel:" + (Babel.version || "unknown") + "|preset:react|fragment-imports:v3";
    }

    static fragmentImportsPlugin({types}) {
        return {
            visitor: {
                ImportDeclaration(path) {
                    const selector = path.node.source?.value;
                    if (!selector?.startsWith("#")) return;

                    const requireCall = types.callExpression(
                        types.memberExpression(types.identifier("fragmentSelfReference"), types.identifier("requireFragment")),
                        [types.stringLiteral(selector), types.memberExpression(
                            types.metaProperty(types.identifier("import"), types.identifier("meta")),
                            types.identifier("url")
                        )]
                    );
                    const awaitedModule = types.awaitExpression(requireCall);
                    const statements = [];

                    if (path.node.specifiers.length === 0) {
                        statements.push(types.expressionStatement(awaitedModule));
                    } else {
                        const wrapper = path.scope.generateUidIdentifier("fragmentModule");
                        statements.push(types.variableDeclaration("const", [types.variableDeclarator(wrapper, awaitedModule)]));

                        path.node.specifiers.forEach((specifier) => {
                            let value;
                            if (types.isImportNamespaceSpecifier(specifier)) {
                                value = types.cloneNode(wrapper);
                            } else if (types.isImportDefaultSpecifier(specifier)) {
                                value = types.memberExpression(types.cloneNode(wrapper), types.identifier("default"));
                            } else {
                                const importedName = specifier.imported.name === undefined ? specifier.imported.value : specifier.imported.name;
                                value = types.memberExpression(types.cloneNode(wrapper), types.stringLiteral(importedName), true);
                            }
                            path.scope.removeBinding(specifier.local.name);
                            statements.push(types.variableDeclaration("var", [
                                types.variableDeclarator(types.identifier(specifier.local.name), value)
                            ]));
                        });
                    }

                    const error = path.scope.generateUidIdentifier("fragmentImportError");
                    const line = path.node.loc?.start?.line || "unknown";
                    const message = "Unable to import '" + selector + "' on line " + line + ": ";
                    const replacement = types.blockStatement([
                        types.tryStatement(
                            types.blockStatement(statements),
                            types.catchClause(error, types.blockStatement([
                                types.throwStatement(types.newExpression(types.identifier("Error"), [
                                    types.binaryExpression("+", types.stringLiteral(message), types.cloneNode(error))
                                ]))
                            ]))
                        )
                    ]);
                    path.replaceWith(replacement);
                }
            }
        };
    }

    static observeImportMaps() {
        if (JavascriptBabelFragment.importMapObserver || typeof MutationObserver === "undefined") return;

        const containsImportMap = (node) => {
            if (!node) return false;
            if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
            return node?.matches?.('script[type="importmap"]') || Boolean(node?.querySelector?.('script[type="importmap"]'));
        };

        JavascriptBabelFragment.importMapObserver = new MutationObserver((mutations) => {
            const changed = mutations.some((mutation) => {
                if (mutation.type === "attributes" && mutation.target?.tagName === "SCRIPT") {
                    return mutation.oldValue === "importmap" || mutation.target.getAttribute("type") === "importmap";
                }
                const target = mutation.target;
                if (target.nodeType === Node.TEXT_NODE) return containsImportMap(target);
                if (target.matches?.('script[type="importmap"]')) return true;
                return Array.from(mutation.addedNodes || []).some(containsImportMap) ||
                    Array.from(mutation.removedNodes || []).some(containsImportMap);
            });
            if (!changed || JavascriptBabelFragment.importMapReloadRequired) return;

            JavascriptBabelFragment.importMapReloadRequired = true;
            JavascriptBabelFragment.metrics.importMapChanges += 1;
            console.warn("The import map changed after js_babel execution began. Reload the page before requiring fragments again.");
            window.dispatchEvent(new CustomEvent("codestrates-importmap-reload-required"));
        });
        JavascriptBabelFragment.importMapObserver.observe(document, {
            attributes: true,
            attributeFilter: ["type"],
            attributeOldValue: true,
            characterData: true,
            childList: true,
            subtree: true
        });
    }

    onFragmentsLoaded() {
        if (this.auto && !Fragment.disableAutorun) {
            this.require({autoRun: true});
        }
    }

    supportsAuto() {
        return true;
    }

    supportsRun() {
        return true;
    }

    static type() {
        return "text/javascript+babel";
    }
}

JavascriptBabelFragment.invalidateDependents = false;
JavascriptBabelFragment.sequence = 0;
JavascriptBabelFragment.pendingCompilations = new Map();
JavascriptBabelFragment.reverseDependencies = new WeakMap();
JavascriptBabelFragment.importMapObserver = null;
JavascriptBabelFragment.importMapReloadRequired = false;
JavascriptBabelFragment.metrics = {
    requireCalls: 0,
    moduleCacheHits: 0,
    inFlightJoins: 0,
    moduleEvaluations: 0,
    forceReloads: 0,
    invalidations: 0,
    dependencyEdges: 0,
    compilationJoins: 0,
    transformCacheHits: 0,
    babelTransforms: 0,
    importMapChanges: 0,
    babelTime: 0,
    dynamicImportTime: 0
};

window.JavascriptBabelFragment = JavascriptBabelFragment;
Fragment.registerFragmentType(JavascriptBabelFragment);
