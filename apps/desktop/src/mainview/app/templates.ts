import { api } from "../lib/api";
import { useLive } from "../lib/resource";
import type { TemplateRecord } from "../../shared/templates";

export const useTemplateCatalog = () =>
	useLive("snapshot:templates", () => api.templateCatalog());

export const allTemplates = (
	catalog: { own: TemplateRecord[]; builtin: TemplateRecord[] } | undefined,
) => (catalog ? [...catalog.own, ...catalog.builtin] : []);
