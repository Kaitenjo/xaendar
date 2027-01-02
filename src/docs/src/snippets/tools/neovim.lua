vim.lsp.config('xaendar', {
  -- Neovim 0.11 and 0.12 start `cmd`, given as a list, in the folder Neovim was opened in
  cmd = function(dispatchers, config)
    return vim.lsp.rpc.start({ 'xd', 'language-server' }, dispatchers, { cwd = config.root_dir })
  end,
  filetypes = { 'html', 'typescript', 'css', 'scss', 'sass', 'less' },
  root_markers = { 'xaendar.json' },
  workspace_required = true,
  -- Opens the suggestions again after a block such as `@if`
  commands = {
    ['editor.action.triggerSuggest'] = function() vim.lsp.completion.get() end,
  },
})
vim.lsp.enable('xaendar')
