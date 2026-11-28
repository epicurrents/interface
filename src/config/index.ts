/**
 * Epicurrents interface settings.
 * @package    epicurrents/interface
 * @copyright  2024 Sampsa Lohi
 * @license    Apache-2.0
 */

import type {
    AppSettings,
    BiosignalResource,
    CommonBiosignalSettings,
    Modify,
    PropertyChangeHandler,
    SettingsChangeContext,
    SettingsValue,
    StateManager,
} from "@epicurrents/core/types"
import { dispatchPropertyChange, EventScopes } from "@epicurrents/core"
import { getModuleProperty, isModuleProperty } from "#config/properties"
import { rgbaToSettingsColor, hexToSettingsColor } from "@epicurrents/core/util"
import { type PythonInterpreterService } from '@epicurrents/pyodide-service/types'
import { InterfaceEvents } from '#events/EventTypes'
import type {
    ApplicationView,
    CommonBiosignalInterfaceSettings,
    InterfaceSettingsField,
    InterfaceSettingsInput,
    InterfaceModuleConfig,
    InterfaceSettings,
} from "#types/config"
import { AppModuleSettings, settings as appSettings } from '#app/modules/app'
import { Log } from "scoped-event-log"
import { EpiCStore } from "#store"
// View configs.
import { config as biosignalViewConfig } from '#app/views/biosignal'
import { config as defaultViewConfig } from '#app/views/default'
import { config as mediaViewConfig } from '#app/views/media'
import { config as radiologyViewConfig } from '#app/views/radiology'

const SCOPE = 'InterfaceSettings'

const _PropertyChangeHandlers = [] as {
    /** Name of the caller (owner) of this handler, if specified. */
    caller: string | null
    /** Name of the field to watch. Updates to this field and any of it's children trigger the hander. */
    field: string
    /** Handler to execute on field update. */
    handler: PropertyChangeHandler<SettingsValue>
}[]

export const applicationViews = new Map<string, ApplicationView>([
    ['biosignal', biosignalViewConfig],
    ['default', defaultViewConfig],
    ['media', mediaViewConfig],
    ['radiology', radiologyViewConfig],
])

/** True for a mergeable configuration branch — a plain object, not an array or a null. */
const isPlainObject = (value: unknown): value is Record<string, unknown> => {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Write a configuration fragment into the **core** settings of the module identified by `moduleCode`
 * (`SETTINGS.modules.<moduleCode>`), recursing into plain-object branches so a host that names one
 * knob leaves its siblings at their module defaults. Arrays replace wholesale — a partial list of
 * derivations or electrode pairs is never what a host means.
 *
 * The settings a module declares in its own `config.ts` are the interface-side tree, and
 * {@link useContext} keeps the two trees separate rather than merging them. Resource classes in the
 * `@epicurrents/*-module` packages read the module-side tree, so anything a resource consults while
 * building itself has to be written here or it silently has no effect.
 * @param moduleCode - Code of the module to configure, e.g. `eeg`.
 * @param values - Configuration fragment to merge into the module's core settings.
 */
export const applyModuleSettings = (moduleCode: string, values: Record<string, unknown>) => {
    const moduleSettings = window.__EPICURRENTS__.RUNTIME?.SETTINGS
                                 .modules[moduleCode] as unknown as Record<string, unknown> | undefined
    if (!moduleSettings) {
        Log.warn(
            `Cannot apply settings to the module '${moduleCode}' before it is registered.`,
        SCOPE)
        return
    }
    const merge = (target: Record<string, unknown>, source: Record<string, unknown>) => {
        for (const [key, value] of Object.entries(source)) {
            const current = target[key]
            if (isPlainObject(value) && isPlainObject(current)) {
                merge(current, value)
            } else {
                target[key] = value
            }
        }
    }
    merge(moduleSettings, values)
}

/**
 * Get the setting `field` value corresponding to an `input` value. Checks if field can be altered by the user
 * and takes into account possible mapped values. Can be used to convert a value of an input field to a value
 * to store in the settings.
 * @param fieldName - Name of the setting field.
 * @param value - Value of the input field.
 * @param fields - List of settings fields for the module.
 * @param settings - Module settings object.
 * @returns Setting field value or undefined if not alterable/not found.
 */
export const getSettingForInput = (
    fieldName: string,
    value: string | number | boolean,
    fields: InterfaceSettingsField[],
    settings: InterfaceModuleConfig['settings']
): SettingsValue => {
    // Only a field the module lists as user-definable may be converted; anything else is not the
    // user's to set, so there is no input value to answer with. The comparison drops the leading
    // module segment, because a settings menu names a field by its qualified path
    // (`emg.trace.color`) while `_userDefinable` keys it by the path within the module
    // (`trace.color`), and comparing the two spaces directly can never match.
    const moduleField = fieldName.slice(fieldName.indexOf('.') + 1)
    if (!Object.keys((settings?._userDefinable ?? {}) as object).includes(moduleField)) {
        return undefined
    }
    const settingField = fields.find(
        f => (f as InterfaceSettingsInput).setting === fieldName
    ) as InterfaceSettingsInput | undefined
    if (settingField) {
        const settingForValue = settingField.valueMap?.filter(v => v[1] === value)[0]
        if (settingForValue) {
            // Found a mapped value for the setting.
            return settingForValue[0]
        } else {
            // No mapped value, just return the input value.
            return value
        }
    } else {
        // Setting field was not found.
        return undefined
    }
}
/**
 * Get the input value corresponding to a settings `field` value. Checks if field can be altered by the user
 * and takes into account possible mapped values. Can be used to convert a value stored in settings to a value
 * to use in an input field.
 * @param fieldName - Name of the setting field.
 * @param value - Settings field value (does not have to be the currently stored value).
 * @param fields - List of settings fields for the module.
 * @param settings - Module settings object.
 * @returns Input field value or undefined if not alterable/not found.
 */
export const getInputForSetting = (
    fieldName: string,
    value: SettingsValue,
    fields: InterfaceSettingsField[],
    settings: InterfaceModuleConfig['settings']
): SettingsValue => {
    // Only a field the module lists as user-definable may be converted; anything else is not the
    // user's to set, so there is no input value to answer with. The comparison drops the leading
    // module segment, because a settings menu names a field by its qualified path
    // (`emg.trace.color`) while `_userDefinable` keys it by the path within the module
    // (`trace.color`), and comparing the two spaces directly can never match.
    const moduleField = fieldName.slice(fieldName.indexOf('.') + 1)
    if (!Object.keys((settings?._userDefinable ?? {}) as object).includes(moduleField)) {
        return undefined
    }
    const settingField = fields.find(
        f => (f as InterfaceSettingsInput).setting === fieldName
    ) as InterfaceSettingsInput | undefined
    if (settingField) {
        const settingForValue = settingField.valueMap?.filter(v => v[0] === value)[0]
        if (settingForValue) {
            // Found a mapped value for the setting.
            return settingForValue[1]
        } else {
            // No mapped value, just return the setting value.
            return value
        }
    } else {
        // Setting field was not found.
        return undefined
    }
}

const INTERFACE = {
    app: appSettings,
    modules: new Map<string, InterfaceModuleConfig>(),
    addPropertyChangeHandler (field: string, handler: PropertyChangeHandler<SettingsValue>, caller?: string) {
        if (typeof field !== 'string' || !field) {
            Log.error(`Invalid field supplied to addPropertyChangeHandler.`, SCOPE)
            return
        }
        const newHandler = {
            field: field,
            handler: handler,
            caller: caller || null,
        }
        for (let i=0; i<_PropertyChangeHandlers.length; i++) {
            const update = _PropertyChangeHandlers[i]
            if (handler === update.handler) {
                if (field === update.field) {
                    Log.debug(`The given handler already existed for field ${field}.`, SCOPE)
                    return
                }
                if (field.startsWith(`${update.field}.`)) {
                    // Listeners of a parent field are notified on updates.
                    Log.debug(
                        `The given handler already existed for parent '${update.field}' of the field '${field}'.`,
                    SCOPE)
                    return
                }
                if (update.field.startsWith(`${field}.`)) {
                    // Replace the child field handler with the new, more general parent field handler.
                    Log.debug(
                        `The given handler already existed for child '${update.field}' of the field '${field}' ` +
                        `and was replaced.`,
                    SCOPE)
                    _PropertyChangeHandlers.splice(i, 1, newHandler)
                    return
                }
                // Same handler, unrelated field: a component that redraws on any of several
                // settings registers one method for each of them, and every one of those
                // registrations has to stand on its own.
            }
        }
        _PropertyChangeHandlers.push(newHandler)
        Log.debug(`Added a handler for ${field}.`, SCOPE)
    },
    getFieldValue (field: string, depth?: number) {
        // Traverse field's "path" to target property
        const fPath = field.split('.')
        // First see if this is a module.
        const modSettings = INTERFACE.modules.get(fPath[0])?.settings
        if (modSettings) {
            fPath.shift() // Remove the module identifier.
        }
        // This is incredibly difficult to type, maybe one day I'll get it right...
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const configFields = modSettings ? [modSettings] : [INTERFACE] as any[]
        let i = 0
        for (const f of fPath) {
            const nextField = configFields[i][f as keyof typeof configFields]
            if (nextField === undefined) {
                Log.debug(`Field '${fPath.join('.')}' was not found in interface settings.`, SCOPE)
                return undefined
            }
            if (
                (depth !== undefined && (
                    depth >= 0 && i === depth ||
                    depth < 0 && i === fPath.length - 1 + depth
                )) ||
                (depth === undefined && i === fPath.length - 1)
            ) {
                // Final field
                const config = configFields.pop()
                return config[f]
            } else {
                configFields.push(nextField)
            }
            i++
        }
        return undefined
    },
    onPropertyUpdate (field: string, newValue?: SettingsValue, oldValue?: SettingsValue) {
        for (const handlerContext of _PropertyChangeHandlers) {
            if (field === handlerContext.field || field.startsWith(`${handlerContext.field}.`)) {
                Log.debug(
                    `Executing ${field} update handler` +
                    (handlerContext.caller ? ' for ' + handlerContext.caller : '') +
                    `.`,
                SCOPE)
                handlerContext.handler(newValue, oldValue)
            }
        }
    },
    removeAllPropertyChangeHandlers () {
        const removed = _PropertyChangeHandlers.splice(0)
        for (const { field, handler } of removed) {
            INTERFACE.removePropertyChangeHandler(field, handler)
        }
        Log.debug(`Removed all ${removed.length} property update handlers.`, SCOPE)
    },
    removeAllPropertyChangeHandlersFor (caller: string) {
        for (let i=0; i<_PropertyChangeHandlers.length; i++) {
            const update = _PropertyChangeHandlers[i]
            if (caller === update.caller) {
                INTERFACE.removePropertyChangeHandler(update.field, update.handler)
                i--
            }
        }
    },
    removePropertyChangeHandler (field: string, handler: PropertyChangeHandler<SettingsValue>) {
        for (let i=0; i<_PropertyChangeHandlers.length; i++) {
            const update = _PropertyChangeHandlers[i]
            if ((field === update.field || field.startsWith(`${update.field}.`)) && handler === update.handler) {
                const caller = _PropertyChangeHandlers.splice(i, 1)[0].caller || ''
                Log.debug(`Removed ${field} handler${caller ? ' for '+ caller : ''}.`, SCOPE)
                return
            }
        }
        Log.debug(`Could not locate the requested ${field} handler.`, SCOPE)
    },
    setFieldValue (field: string, value: SettingsValue, context?: SettingsChangeContext) {
        // Settings object should have the reference to object proto removed, but just in case.
        if (field.includes('__proto__')) {
            Log.warn(
                `Field ${field} passed to setFieldValue contains insecure property name '_proto__' and weas ignored.`,
            SCOPE)
            return
        }
        // Traverse field's "path" to target property.
        const fPath = field.split('.')
        // First see if this is a module.
        const modSettings = fPath[0] === 'app' ? INTERFACE.app : INTERFACE.modules.get(fPath[0])?.settings
        if (modSettings) {
            fPath.shift() // Remove the module identifier.
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const settingsField = modSettings ? [modSettings] : [INTERFACE] as any[]
        let i = 0
        for (const f of fPath) {
            if (i === fPath.length - 1) {
                if (
                    settingsField[i] === undefined ||
                    settingsField[i][f as keyof typeof settingsField] === undefined
                ) {
                    Log.debug(
                        `Settings field '${fPath.join('.')}' was not found in interface settings.`,
                        SCOPE
                    )
                    return false
                }
                // Final field.
                const local = settingsField.pop()
                if (typeof value === 'string') {
                    // Parse possible color code.
                    value = rgbaToSettingsColor(value) ||
                            hexToSettingsColor(value) ||
                            value
                }
                // Check constructors for type match (TODO: Should null be a valid settings value?).
                if (local[f].constructor === value?.constructor) {
                    const old = local[f]
                    local[f] = value
                    Log.debug(`Changed settings field '${field}' value.`, SCOPE)
                    INTERFACE.onPropertyUpdate(field, value, old)
                    // Broadcast the change on the shared event bus under the interface scope
                    // so subscribers can react to it.
                    const bus = window.__EPICURRENTS__?.EVENT_BUS
                    if (bus) {
                        dispatchPropertyChange(bus, EventScopes.INTERFACE, field, value, old, 'after', {
                            event: InterfaceEvents.SETTING_CHANGED,
                            origin: INTERFACE,
                            source: context?.source,
                        })
                    }
                }
                return true
            } else {
                settingsField.push(settingsField[i][f as keyof typeof settingsField])
            }
            i++
        }
        // Is it even possible to reach this point?
        Log.error(`Could not change interface settings field '${field}'; the field was not found.`, SCOPE)
        return false
    }
} as InterfaceSettings
export default INTERFACE

/**
 * Get component properties for the active resource context.
 * @param store - The vuex store object.
 * @param component - Possible calling component name.
 * @returns Scoped component properties.
 */
export const useActiveContext = (store: EpiCStore, component?: string) => {
    const activeModality = store.getters.getActiveResource()?.modality || ''
    return useContext(store, activeModality, component)
}

/**
 * Get component properties for the app context.
 * @param store - The vuex store object.
 * @param component - Possible calling component name.
 * @returns Scoped component properties.
 */
export const useAppContext = (store: EpiCStore, component?: string) => {
    const scopeProps = useContext(store, 'app', component)
    const typifiedProps = scopeProps as unknown as Modify<typeof scopeProps, {
        SETTINGS: AppSettings & AppModuleSettings
    }>
    return typifiedProps
}

/**
 * Get component properties for biosignal context resources.
 * @param store - The vuex store object.
 * @param component - Possible calling component name.
 * @returns Scoped biosignal component properties.
 */
export const useBiosignalContext = (store: EpiCStore, component?: string) => {
    const activeModality = store.getters.getActiveResource()?.modality || ''
    const scopeProps = useContext(store, activeModality, component)
    const typifiedProps = scopeProps as unknown as Modify<typeof scopeProps, {
        SETTINGS: typeof scopeProps['SETTINGS'] & CommonBiosignalSettings & CommonBiosignalInterfaceSettings
    }>
    return {
        /**
         * Currently active biosignal resource.
         * @remarks
         * These scoped properties are only meant to be used inside components that display
         * data from active resources and expect that active recording cannot be null.
         */
        RESOURCE: store.getters.getActiveResource() as BiosignalResource,
        ...typifiedProps,
    }
}

/**
 * Get component properties for the given resource `context`.
 * @param store - The vuex store object.
 * @param context - Resource context to use.
 * @param component - Possible calling component name.
 * @returns Component properties for the given context.
 */
export const useContext = (store: Pick<EpiCStore, "state">, context: string, component?: string) => {
    const activeSchemas = context === 'app'
                        ? undefined
                        : INTERFACE.modules.get(context)?.schemas
    /**
     * Build a Proxy that reads and writes two settings objects without merging them.
     * When both objects carry the same key with plain-object values, the returned value
     * is itself a Proxy that recursively applies the same two-source resolution — so
     * nested keys can live in either source without one shadowing the other.
     * Interface values take precedence over module values on conflict.
     */
    const makeSettingsProxy = (intfObj: Record<string, unknown> | null | undefined,
                               mainObj: Record<string, unknown> | null | undefined): unknown => {
        const proxy: Record<string | symbol, unknown> = new Proxy({} as Record<string | symbol, unknown>, {
            get (_, name, receiver) {
                const intfVal = intfObj && Reflect.has(intfObj, name)
                              ? Reflect.get(intfObj, name, receiver) : undefined
                const mainVal = mainObj && Reflect.has(mainObj, name)
                              ? Reflect.get(mainObj, name, receiver) : undefined
                // Both values are plain objects — recurse rather than merge.
                if (intfVal !== undefined && mainVal !== undefined
                    && typeof intfVal === 'object' && !Array.isArray(intfVal)
                    && typeof mainVal === 'object' && !Array.isArray(mainVal)) {
                    return makeSettingsProxy(
                        intfVal as Record<string, unknown>,
                        mainVal as Record<string, unknown>
                    )
                }
                if (intfVal !== undefined) return intfVal
                return mainVal
            },
            set (_, name, value, receiver) {
                // Write to whichever source declares the field; interface wins on conflict.
                if (intfObj && Reflect.has(intfObj, name)) {
                    return Reflect.set(intfObj, name, value, receiver)
                }
                if (mainObj && Reflect.has(mainObj, name)) {
                    return Reflect.set(mainObj, name, value, receiver)
                }
                // New field: default to interface settings.
                if (intfObj) return Reflect.set(intfObj, name, value, receiver)
                return false
            },
            has (_, name) {
                return Boolean((intfObj && Reflect.has(intfObj, name))
                            || (mainObj && Reflect.has(mainObj, name)))
            },
            // Enumerating a joined object lists the keys of both sources, so `Object.keys` and `Object.entries` on a
            // field both trees declare, such as `_userDefinable`, see every key rather than none.
            ownKeys () {
                const keys = new Set<string | symbol>([
                    ...(intfObj ? Reflect.ownKeys(intfObj) : []),
                    ...(mainObj ? Reflect.ownKeys(mainObj) : []),
                ])
                return [...keys]
            },
            getOwnPropertyDescriptor (_, name) {
                if (!(intfObj && Reflect.has(intfObj, name)) && !(mainObj && Reflect.has(mainObj, name))) {
                    return undefined
                }
                const source = intfObj && Reflect.has(intfObj, name) ? intfObj : mainObj!
                const descriptor = Reflect.getOwnPropertyDescriptor(source, name)
                return {
                    configurable: true,
                    enumerable: descriptor?.enumerable ?? true,
                    value: proxy[name],
                    writable: true,
                }
            },
        })
        return proxy
    }
    const intfSettingsRoot = context === 'app' ? INTERFACE.app : INTERFACE.modules.get(context)?.settings
    const mainSettingsRoot = context === 'app' ? store.state.SETTINGS.app : store.state.SETTINGS.modules[context]
    const settingsProxy = makeSettingsProxy(
        intfSettingsRoot as Record<string, unknown> | undefined,
        mainSettingsRoot as Record<string, unknown> | undefined
    )
    // Include reference to possible Pyodide service and information about SharedArrayBuffer support.
    const pyodide = {
        /** Pyodide service or null if not available. */
        service: window.__EPICURRENTS__?.RUNTIME?.SERVICES
                 ?.get('pyodide') as unknown as PythonInterpreterService || null,
        /** Is memory manager and SharedArrayBuffer support available. */
        usesMemoryManager: window.__EPICURRENTS__?.RUNTIME?.SETTINGS?.app?.useMemoryManager || false as boolean,
    }
    const contextId = `${component || 'Component'}-${store.state.APP.runningId++}`
    return {
        /** A unique id created for this method call. */
        ID: contextId,
        /** Epicurrents runtime state manager. */
        RUNTIME: window.__EPICURRENTS__.RUNTIME as StateManager,
        /** Possibe Pyodide service properties. */
        PYODIDE: pyodide,
        SCOPE: context,
        SCHEMAS: activeSchemas,
        SETTINGS: settingsProxy as AppSettings['app'] & { [key: string]: unknown },
        /**
         * Utility method to watch a value for changes, whichever layer owns it: an interface-owned
         * module property addressed as `<module>.<property>`, else a settings field in the interface
         * settings or, if it is not declared there, in the core app settings. Updates to a settings
         * field and any of its children trigger the handler. Handlers are registered under this
         * context's `ID`, so `removePropertyChangeHandlers` removes every handler added through this
         * context, from every layer.
         * @param field - Name of the module property or settings field, scope included (e.g. `eeg.navigator.relativeTime`, `eeg.trend-visible`).
         * @param handler - Method to call when the field updates.
         */
        addPropertyChangeHandler: (field: string, handler: PropertyChangeHandler<SettingsValue>) => {
            if (isModuleProperty(field)) {
                // A module property is announced on the shared bus rather than through either
                // settings registry, so it is watched there. Resolution is by the qualified
                // `<module>.<property>` name, which is unique across owners in a way a bare
                // property name would not be — `sensitivity` alone belongs to a resource and a
                // montage both.
                const bus = window.__EPICURRENTS__?.EVENT_BUS
                bus?.addScopedEventListener(
                    `property-change:${field}`,
                    (event) => {
                        const detail = (event as CustomEvent).detail
                        handler(detail?.newValue, detail?.oldValue)
                    },
                    contextId,
                    EventScopes.INTERFACE,
                    'after',
                )
                return
            }
            if (INTERFACE.getFieldValue(field) !== undefined) {
                INTERFACE.addPropertyChangeHandler(field, handler, contextId)
            } else {
                store.state.SETTINGS.addPropertyUpdateHandler(field, handler, contextId)
            }
        },
        /**
         * Utility method to read a value by name, whichever layer owns it: an interface-owned module
         * property addressed as `<module>.<property>`, else a settings field from the interface
         * settings, else the same field from the core app settings.
         * @param field - Name of the module property or settings field.
         * @param depth - Optional depth to match; settings fields only, a property has no branch to address.
         * @returns Value of the field or undefined if not found.
         */
        getFieldValue: (field: string, depth?: number) => {
            if (isModuleProperty(field)) {
                // A module property is a single value rather than a branch of a settings tree, so
                // `depth` has nothing to address and is ignored.
                return getModuleProperty(field) as SettingsValue
            }
            const intfValue = INTERFACE.getFieldValue(field, depth)
            if (intfValue !== undefined) {
                return intfValue
            }
            return store.state.SETTINGS.getFieldValue(field, depth)
        },
        /**
         * Utility method to remove every property change handler added through this context, from both
         * the interface settings and the core app settings.
         */
        removePropertyChangeHandlers: () => {
            INTERFACE.removeAllPropertyChangeHandlersFor(contextId)
            store.state.SETTINGS.removeAllPropertyUpdateHandlersFor(contextId)
            window.__EPICURRENTS__?.EVENT_BUS?.removeAllScopedEventListeners(contextId, EventScopes.INTERFACE)
        },
        /**
         * Utility method to set the `value` of the given settings `field` primarily in the interface settings
         * or failing that in the core app settings. This will not save the field value to local storage.
         * @param field - Name of the settings field.
         * @param value - New value to set.
         * @returns Value of the field or undefined if not found.
         */
        setFieldValue: (field: string, value: SettingsValue, context?: SettingsChangeContext) => {
            if (INTERFACE.setFieldValue(field, value, context)) {
                return true
            }
            return store.state.SETTINGS.setFieldValue(field, value, context)
        },
    }
}
