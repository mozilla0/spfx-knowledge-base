import * as React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Version } from '@microsoft/sp-core-library';
import {
  type IPropertyPaneConfiguration,
  type IPropertyPaneDropdownOption,
  PropertyPaneDropdown,
  PropertyPaneSlider,
  PropertyPaneTextField,
  PropertyPaneToggle
} from '@microsoft/sp-property-pane';
import { BaseClientSideWebPart } from '@microsoft/sp-webpart-base';
import type { IReadonlyTheme } from '@microsoft/sp-component-base';

import * as strings from 'KnowledgeBaseWebPartStrings';
import RecentDocs from './components/RecentDocs';
import type { IRecentDocsProps } from './components/RecentDocs';
import { KbService } from '../knowledgeBase/services/KbService';
import { isDarkTheme } from '../../shared/theme';

export interface IRecentDocsWebPartProps {
  listId: string;
  title: string;
  count: number;
  /** Seite mit dem Wissenswerk-Webpart; Links öffnen dort die Seite. */
  kbPageUrl: string;
  showFollowed: boolean;
}

/** Webpart «Zuletzt geändert»: neueste Wissensseiten und Seiten von Autoren, denen man folgt. */
export default class RecentDocsWebPart extends BaseClientSideWebPart<IRecentDocsWebPartProps> {
  private _root: Root | undefined;
  private _service: KbService | undefined;
  private _serviceListId: string | undefined;
  private _error: string | undefined;
  private _dark = false;
  private _libraries: IPropertyPaneDropdownOption[] = [];

  protected async onInit(): Promise<void> {
    await super.onInit();
    await this._connect();
  }

  private async _connect(): Promise<void> {
    this._error = undefined;
    if (!this.properties.listId) {
      this._service = undefined;
      return;
    }
    if (this._service && this._serviceListId === this.properties.listId) return;
    try {
      this._service = await KbService.create(this.context.spHttpClient, this.context.pageContext.web.absoluteUrl, this.properties.listId);
      this._serviceListId = this.properties.listId;
    } catch (e) {
      this._service = undefined;
      this._error = (e as Error).message;
    }
  }

  public render(): void {
    const props: IRecentDocsProps = {
      service: this._service,
      error: this._error,
      title: this.properties.title,
      count: this.properties.count || 10,
      kbPageUrl: this.properties.kbPageUrl,
      showFollowed: this.properties.showFollowed !== false,
      isDarkTheme: this._dark,
      onConfigure: () => this.context.propertyPane.open()
    };
    if (!this._root) this._root = createRoot(this.domElement);
    this._root.render(React.createElement(RecentDocs, props));
  }

  protected onThemeChanged(theme: IReadonlyTheme | undefined): void {
    if (!theme) return;
    this._dark = isDarkTheme(theme);
    if (this._root) this.render();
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
          header: { description: strings.RecentDescription },
          groups: [
            {
              groupName: strings.BasicGroupName,
              groupFields: [
                PropertyPaneDropdown('listId', { label: strings.LibraryFieldLabel, options: this._libraries, selectedKey: this.properties.listId }),
                PropertyPaneTextField('title', { label: strings.RecentTitleLabel, placeholder: strings.RecentDefaultTitle }),
                PropertyPaneSlider('count', { label: strings.RecentCountLabel, min: 3, max: 30, step: 1, value: this.properties.count || 10 }),
                PropertyPaneTextField('kbPageUrl', { label: strings.RecentKbPageLabel, description: strings.RecentKbPageHint }),
                PropertyPaneToggle('showFollowed', { label: strings.RecentShowFollowedLabel })
              ]
            }
          ]
        }
      ]
    };
  }
}
