<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Parse pasted SKU batches in `enderecamento-massa.ts` and commit one final position through the existing offline queue, so validation precedes all writes.
- Use `skusDaPosicao` for all position-to-product indexes and counts; barcode extraction is only for scanning, never stored SKU lists.
- Export from an immutable map snapshot without pulling remote state or clearing history, so file generation cannot regress live addressing.
- Pass collaborator avatar maps from the Caixas Fechadas page into its position panel explicitly, with a null fallback for missing avatars, so the withdrawal dialog never relies on parent-local variables.
