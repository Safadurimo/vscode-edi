/**
 * Format an EDI document by placing each segment on its own line.
 * Handles both `~` and `~\n` as segment terminators.
 */
export function formatEdi(text: string): string {
    // Normalize line endings
    const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    // Split on ~ (segment terminator), removing any trailing whitespace/newlines after ~
    const segments = normalized.split(/~[\n]?/).filter(s => s.trim().length > 0);
    if (segments.length === 0) {
        return '';
    }
    return segments.map(s => s.trim()).join('~\n') + '~\n';
}
