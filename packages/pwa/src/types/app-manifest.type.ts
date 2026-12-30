/**
 * The fields of a web app manifest the build checks, any of which the file of the project may lack.
 */
export type AppManifest = {
  readonly name?: string;
  readonly short_name?: string;
  readonly start_url?: string;
  readonly display?: string;
  readonly display_override?: readonly string[];
  readonly icons?: readonly { readonly src?: string, readonly sizes?: string, readonly type?: string, readonly purpose?: string }[];
};
