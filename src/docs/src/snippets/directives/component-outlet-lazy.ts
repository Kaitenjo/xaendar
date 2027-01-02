const loaders = {
  hero: async () => (await import('./hero/hero.xd.component')).HeroComponent,
  gallery: async () => (await import('./gallery/gallery.xd.component')).GalleryComponent
};

export class CmsBlockComponent extends CustomElement {
  @Property.required()
  public accessor type!: InputSignal<keyof typeof loaders>;

  // <section @@componentOutlet(component="{ block() }") />
  public readonly block = resource(() => this.type(), ({ params }) => loaders[params](), { owner: this });
}
