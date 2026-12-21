import * as React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Version } from '@microsoft/sp-core-library';
import {
  type IPropertyPaneConfiguration,
  type IPropertyPaneDropdownOption,
  PropertyPaneDropdown,
  PropertyPaneTextField,
  PropertyPaneToggle
} from '@microsoft/sp-property-pane';
import { BaseClientSideWebPart } from '@microsoft/sp-webpart-base';
import type { IReadonlyTheme } from '@microsoft/sp-component-base';

import * as strings from 'KnowledgeBaseWebPartStrings';
import KnowledgeBase from './components/KnowledgeBase';
import type { IKnowledgeBaseProps } from './components/IKnowledgeBaseProps';
import { KbService } from './services/KbService';

export interface IKnowledgeBaseWebPartProps {
  listId: string;
  title: string;
  showTree: boolean;
}

/** Relative Helligkeit einer Hex-Farbe (0 = schwarz, 1 = weiss). */
function luminance(color: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export default class KnowledgeBaseWebPart extends BaseClientSideWebPart<IKnowledgeBaseWebPartProps> {
  private _isDarkTheme: boolean = false;
  private _root: Root | undefined;
  private _service: KbService | undefined;
  private _serviceListId: string | undefined;
  private _initError: string | undefined;
  private _libraries: IPropertyPaneDropdownOption[] = [];

  public render(): void {
    const libraryTitle =
      (this._libraries.find((l) => l.key === this.properties.listId)?.text as string | undefined) ??
      this._service?.libraryUrl.split('/').pop() ??
      '';
    const element: React.ReactElement<IKnowledgeBaseProps> = React.createElement(KnowledgeBase, {
      service: this._service,
      initError: this._initError,
      title: this.properties.title,
      libraryTitle,
      showTree: this.properties.showTree !== false,
      isDarkTheme: this._isDarkTheme,
      onConfigure: () => this.context.propertyPane.open()
    });

    if (!this._root) {
      this._root = createRoot(this.domElement);
    }
    this._root.render(element);
  }

  protected async onInit(): Promise<void> {
    await super.onInit();
    await this._connect();
  }

  private async _connect(): Promise<void> {
    this._initError = undefined;
    if (!this.properties.listId) {
      this._service = undefined;
      this._serviceListId = undefined;
      return;
    }
    if (this._serviceListId === this.properties.listId && this._service) return;
    try {
      this._service = await KbService.create(this.context.spHttpClient, this.context.pageContext.web.absoluteUrl, this.properties.listId);
      this._serviceListId = this.properties.listId;
    } catch (e) {
      this._service = undefined;
      this._initError = (e as Error).message;
    }
  }

  protected async onPropertyPaneConfigurationStart(): Promise<void> {
    if (this._libraries.length > 0) return;
    const libs = await KbService.getLibraries(this.context.spHttpClient, this.context.pageContext.web.absoluteUrl);
    this._libraries = libs.map((l) => ({ key: l.id, text: l.title }));
    this.context.propertyPane.refresh();
  }

  protected onPropertyPaneFieldChanged(propertyPath: string, oldValue: unknown, newValue: unknown): void {
    super.onPropertyPaneFieldChanged(propertyPath, oldValue, newValue);
    if (propertyPath === 'listId' && oldValue !== newValue) {
      this._connect().then(
        () => this.render(),
        () => this.render()
      );
    }
  }

  protected onThemeChanged(currentTheme: IReadonlyTheme | undefined): void {
    if (!currentTheme) return;
    // Dunkel, wenn invertierter Abschnitt oder dunkler Seitenhintergrund (dunkles Site-Theme)
    const bg = currentTheme.semanticColors?.bodyBackground ?? currentTheme.palette?.white ?? '#ffffff';
    this._isDarkTheme = !!currentTheme.isInverted || luminance(bg) < 0.4;
    if (this._root) this.render();
  }

  protected onDispose(): void {
    this._root?.unmount();
    this._root = undefined;
  }

  protected get dataVersion(): Version {
    return Version.parse('1.0');
  }

  protected getPropertyPaneConfiguration(): IPropertyPaneConfiguration {
    return {
      pages: [
        {
          header: { description: strings.PropertyPaneDescription },
          groups: [
            {
              groupName: strings.BasicGroupName,
              groupFields: [
                PropertyPaneDropdown('listId', {
                  label: strings.LibraryFieldLabel,
                  options: this._libraries,
                  selectedKey: this.properties.listId
                }),
                PropertyPaneTextField('title', { label: strings.TitleFieldLabel }),
                PropertyPaneToggle('showTree', { label: strings.ShowTreeLabel })
              ]
            }
          ]
        }
      ]
    };
  }
}
