/**
 * Parse tech stack input from forms.
 * Handles both Tagify JSON array format and comma-separated string format.
 * @param {string} input - Raw tech stack input from the form
 * @returns {string[]} - Array of trimmed, non-empty tech stack strings
 */
function parseTechStack(input) {
    if (!input) return [];

    // Handle Tagify JSON array format: [{"value":"Node"},{"value":"Express"}]
    if (input.trim().startsWith("[")) {
        try {
            return JSON.parse(input)
                .map((t) => t.value.trim())
                .filter((t) => t);
        } catch (e) {
            // Fall through to comma-separated parsing
        }
    }

    // Handle comma-separated format: "Node, Express, MongoDB"
    return input
        .split(",")
        .map((tech) => tech.trim())
        .filter((tech) => tech);
}

module.exports = parseTechStack;
