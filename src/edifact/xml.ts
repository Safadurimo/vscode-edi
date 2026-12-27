// Kleiner XML-Leser für die BDEW-Dateien: Elemente, Attribute und Text, ohne DTD und Namensräume.

export interface XmlNode {
	name: string;
	attributes: Record<string, string>;
	children: XmlNode[];
	text: string;
}

const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!(?:[^>])*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;

export function parseXml(source: string): XmlNode {
	const root: XmlNode = { name: '', attributes: {}, children: [], text: '' };
	const stack = [root];
	for (const [, cdata, closing, opening, attributes, selfClosing, text] of source.matchAll(TOKEN)) {
		const top = stack[stack.length - 1];
		if (opening) {
			const node: XmlNode = { name: opening, attributes: {}, children: [], text: '' };
			for (const [, key, double, single] of attributes.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
				node.attributes[key] = decodeEntities(double ?? single);
			}
			top.children.push(node);
			if (!selfClosing) {
				stack.push(node);
			}
		} else if (closing) {
			if (stack.length < 2 || top.name !== closing) {
				throw new Error(`Ungültiges XML: </${closing}> ohne passenden Anfang.`);
			}
			stack.pop();
		} else {
			top.text += cdata ?? (text ? decodeEntities(text) : '');
		}
	}
	if (stack.length !== 1 || root.children.length !== 1) {
		throw new Error('Ungültiges XML: unvollständige Datei.');
	}
	return root.children[0];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };

function decodeEntities(value: string): string {
	return value.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, decimal, name) =>
		hex ? String.fromCodePoint(parseInt(hex, 16)) : decimal ? String.fromCodePoint(Number(decimal)) : ENTITIES[name] ?? all);
}
