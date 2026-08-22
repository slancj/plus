{
  description = "Dev shell for Plus (Tauri + Vite)";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs =
    { self, nixpkgs, flake-utils }:
    flake-utils.lib.eachDefaultSystem (
      system:
      let
        pkgs = import nixpkgs { inherit system; };
      in
      {
        devShells.default = pkgs.mkShell {
          packages = with pkgs; [
            pkg-config
            glib
            gtk3
            gdk-pixbuf
            pango
            cairo
            atkmm
            libsoup_3
            webkitgtk_4_1
            librsvg
          ];
          shellHook = ''
            mkdir -p .pkgconfig
            ln -sf "${pkgs.librsvg.dev}/lib/pkgconfig/librsvg-2.0.pc" .pkgconfig/rsvg-2.0.pc
            export PKG_CONFIG_PATH="$PWD/.pkgconfig:${pkgs.librsvg.dev}/lib/pkgconfig:${pkgs.gdk-pixbuf}/lib/pkgconfig:$PKG_CONFIG_PATH"
            export GDK_PIXBUF_MODULE_FILE="${pkgs.gdk-pixbuf}/lib/gdk-pixbuf-2.0/2.10.0/loaders.cache"
          '';
        };
      }
    );
}
