const menuService = require("../services/cmsMenuService");

const listMenu = async (req, res) => {
  const items = await menuService.listItems();
  return res.json({ success: true, data: { items } });
};

const createMenuItem = async (req, res) => {
  const item = await menuService.createItem(req.body, req.admin.id);
  return res.status(201).json({ success: true, message: "Item menu berhasil ditambahkan", data: { item } });
};

const updateMenuItem = async (req, res) => {
  const item = await menuService.updateItem(req.validated.params.id, req.body, req.admin.id);
  return res.json({ success: true, message: "Item menu berhasil diperbarui", data: { item } });
};

const deleteMenuItem = async (req, res) => {
  await menuService.deleteItem(req.validated.params.id);
  return res.json({ success: true, message: "Item menu berhasil dihapus" });
};

const reorderMenu = async (req, res) => {
  const items = await menuService.reorderItems(req.body.items, req.admin.id);
  return res.json({ success: true, message: "Urutan menu berhasil disimpan", data: { items } });
};

const syncDefaultMenu = async (req, res) => {
  const result = await menuService.syncDefaults(req.body.items, req.admin.id);
  return res.json({
    success: true,
    message: result.inserted > 0 ? `${result.inserted} item menu bawaan ditambahkan` : "Semua menu bawaan sudah ada",
    data: result,
  });
};

module.exports = { listMenu, createMenuItem, updateMenuItem, deleteMenuItem, reorderMenu, syncDefaultMenu };
