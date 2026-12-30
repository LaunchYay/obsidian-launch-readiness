import { type App, Modal, normalizePath, Notice, Plugin, Setting } from 'obsidian';
import { look } from './check';
import { noteName, verdict, writeNote } from './note';

export default class LaunchReadinessPlugin extends Plugin {
	private last = '';

	async onload(): Promise<void> {
		const kept = (await this.loadData()) as { last?: string } | null;
		this.last = kept?.last ?? '';

		this.addCommand({
			id: 'check',
			name: 'Check a home page',
			callback: () => {
				new AddressModal(this.app, this.pageOfNote() ?? this.last, (address) => {
					void this.check(address);
				}).open();
			},
		});
	}

	/** The page an earlier note of ours is about, when that note is open. */
	private pageOfNote(): string | undefined {
		const file = this.app.workspace.getActiveFile();
		const page: unknown = file ? this.app.metadataCache.getFileCache(file)?.frontmatter?.['launch-check'] : undefined;
		return typeof page === 'string' ? page : undefined;
	}

	private async check(address: string): Promise<void> {
		this.last = address;
		await this.saveData({ last: address });
		const waiting = new Notice(`Looking at ${address}`, 0);
		try {
			const report = await look(address);
			const now = new Date();
			const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
			const folder = this.app.fileManager.getNewFileParent(this.app.workspace.getActiveFile()?.path ?? '');
			const name = noteName(report.url, day);
			let path = normalizePath(`${folder.path}/${name}.md`);
			for (let n = 2; this.app.vault.getAbstractFileByPath(path); n++) path = normalizePath(`${folder.path}/${name} (${n}).md`);
			const file = await this.app.vault.create(path, writeNote(report, day));
			await this.app.workspace.getLeaf(true).openFile(file);
			new Notice(verdict(report));
		} catch (error) {
			new Notice(`That page couldn't be looked at: ${error instanceof Error ? error.message : String(error)}`);
		} finally {
			waiting.hide();
		}
	}
}

class AddressModal extends Modal {
	constructor(
		app: App,
		private address: string,
		private go: (address: string) => void,
	) {
		super(app);
	}

	onOpen(): void {
		this.setTitle('Which home page?');
		new Setting(this.contentEl)
			.setName('Address')
			.setDesc('A published page or your own local server.')
			.addText((text) => {
				text.setPlaceholder('example.com')
					.setValue(this.address)
					.onChange((value) => {
						this.address = value;
					});
				text.inputEl.addEventListener('keydown', (event) => {
					if (event.key !== 'Enter' || event.isComposing) return;
					event.preventDefault();
					this.send();
				});
				text.inputEl.select();
			});
		new Setting(this.contentEl).addButton((button) =>
			button
				.setButtonText('Check')
				.setCta()
				.onClick(() => {
					this.send();
				}),
		);
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private send(): void {
		const address = this.address.trim();
		if (!address) return;
		this.close();
		this.go(address);
	}
}
