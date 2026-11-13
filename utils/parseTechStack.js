/**
 * Parse tech stack input from forms.
 * Handles Tagify JSON array format, comma-separated strings, and plain arrays
 * (sent when the form field is repeated).
 * @param {string|string[]} input - Raw tech stack input from the form
 * @returns {string[]} - Array of trimmed, non-empty, de-duplicated tech stack strings
 */
function clean(items) {
    const seen = new Set();
    const result = [];
    for (const item of items) {
        // Tagify sends objects like {"value":"Node"}; everything else should be a string
        const raw = item && typeof item === "object" ? item.value : item;
        if (typeof raw !== "string") continue;
        const value = raw.trim();
        if (!value || seen.has(value.toLowerCase())) continue;
        seen.add(value.toLowerCase());
        result.push(value);
    }
    return result;
}

function parseTechStack(input) {
    if (!input) return [];

    if (Array.isArray(input)) return clean(input);
    if (typeof input !== "string") return [];

    // Handle Tagify JSON array format: [{"value":"Node"},{"value":"Express"}]
    if (input.trim().startsWith("[")) {
        try {
            const parsed = JSON.parse(input);
            if (Array.isArray(parsed)) return clean(parsed);
        } catch (e) {
            // Fall through to comma-separated parsing
        }
    }

    // Handle comma-separated format: "Node, Express, MongoDB"
    return clean(input.split(","));
}

module.exports = parseTechStack;
