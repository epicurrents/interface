/**
 * The name an annotation event is shown by, worked out when it is shown rather than stored: the label a reader typed,
 * else the name of the event's primary code, else the label of its class.
 *
 * An event coded in a standard needs no typed label, and keeping it blank keeps free text out of what is saved. A
 * module names the codes of the standards it knows by registering a namer here; the viewer core knows none of them.
 * The primary code is that of the first registered standard the event carries a code in. It is a display convention
 * and ranks nothing: what the codes mean does not depend on it. A namer may come with a describer, which lists what
 * the primary code says for a reader who wants more than its name.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

/** Readable name of a code's value, or `null` when the value cannot be named. */
export type CodeNamer = (value: number | string) => string | null

/** Readable account of everything a code's value says, or the empty list when nothing in it can be read. */
export type CodeDescriber = (value: number | string) => string[]

/** An annotation event, as far as naming needs it. */
export type NamedEvent = {
    class: string
    codes?: Record<string, number | string>
    label: string
}

/** The annotation classes of a module's settings, as far as naming needs them. */
export type NamedEventClasses = Record<string, { label: string, name: string }>

/** Describers by standard. */
const _describers = new Map<string, CodeDescriber>()
/** Namers by standard, in registration order. */
const _namers = new Map<string, CodeNamer>()

/**
 * What `event`'s primary code says, as its describer lists it; the empty list when the code's standard has no
 * describer or the event carries no code.
 * @param event - The event.
 */
export function codedEventDescription (event: Pick<NamedEvent, 'codes'>) {
    const primary = primaryEventCode(event)
    return primary ? (_describers.get(primary.standard)?.(primary.value) ?? []) : []
}

/**
 * The name of `event`'s primary code, or the empty string when it carries none a namer can name.
 * @param event - The event.
 */
export function codedEventName (event: Pick<NamedEvent, 'codes'>) {
    const primary = primaryEventCode(event)
    return primary ? (_namers.get(primary.standard)?.(primary.value) ?? '') : ''
}

/**
 * The name `event` is shown by: its label, unless blank, else the name of its primary code, else the label of its
 * class. The empty string when it has none of them, for the caller to fill in.
 * @param event - The event.
 * @param classes - The annotation classes of the module showing the event.
 * @param translate - Translates a class label, which is an interface string; a typed label and a code's name are not.
 */
export function eventDisplayName (
    event: NamedEvent,
    classes: NamedEventClasses = {},
    translate: (label: string) => string = label => label,
) {
    // A label of nothing but whitespace would show as a blank, so it is read as no label.
    if (event.label.trim()) {
        return event.label
    }
    const coded = codedEventName(event)
    if (coded) {
        return coded
    }
    for (const [key, eventClass] of Object.entries(classes)) {
        if (key === event.class || eventClass.name === event.class) {
            return translate(eventClass.label)
        }
    }
    return ''
}

/**
 * The name `event` is shown by on `resource`: `name`, led by the annotator when the event belongs to an annotation set
 * other than the active one, since the sets of several annotators are shown over the same signal.
 * @param name - The display name of the event.
 * @param event - The event.
 * @param resource - The resource the event is on.
 */
export function nameWithinSet (
    name: string,
    event: { annotator?: string | null },
    resource: { activeAnnotationSet: string, annotationSets: readonly { id: string, label: string }[] },
) {
    // The events of a named set carry its label as their annotator.
    const inOtherSet = !!event.annotator && resource.annotationSets.some(
        set => set.label === event.annotator && set.id !== resource.activeAnnotationSet
    )
    return inOtherSet ? `${event.annotator}: ${name}` : name
}

/**
 * The code an event is named by: the code of the first registered standard the event carries a non-empty code in, or
 * `null` when it carries none.
 * @param event - The event.
 */
export function primaryEventCode (event: Pick<NamedEvent, 'codes'>) {
    // An event created from a class template may carry its codes as an empty array.
    if (!event.codes || Array.isArray(event.codes)) {
        return null
    }
    for (const standard of _namers.keys()) {
        const value = event.codes[standard]
        if (value !== undefined && value !== '') {
            return { standard, value }
        }
    }
    return null
}

/**
 * Name the codes of `standard` with `namer`, and optionally describe them with `describer`. A standard registered
 * again keeps its place in the order, and loses a describer it is not given again.
 * @param standard - The standard, by the identifier its codes are stored under (`hed`).
 * @param namer - Returns the readable name of a code's value.
 * @param describer - Returns the readable account of everything a code's value says.
 */
export function registerCodeNamer (standard: string, namer: CodeNamer, describer?: CodeDescriber) {
    _namers.set(standard, namer)
    if (describer) {
        _describers.set(standard, describer)
    } else {
        _describers.delete(standard)
    }
}

/**
 * Forget every registered namer. For tests.
 */
export function resetCodeNamers () {
    _describers.clear()
    _namers.clear()
}
