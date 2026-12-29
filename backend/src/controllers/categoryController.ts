import { Response } from "express";
import Category from "../models/Category";
import { AuthRequest } from "../middlewares/authMiddleware";
import { HttpError } from "../utils/httpError";
import {
  readBody,
  readText,
  readCategoryType,
  readObjectId,
  CategoryType,
} from "../utils/validation";

const FIELDS = ["name", "type"];
const notFound = () => new HttpError(404, "Catégorie non trouvée");

const ownedFilter = (req: AuthRequest) => ({
  _id: readObjectId(req.params.id, "Catégorie"),
  user: req.userId as string,
});

export const createCategory = async (req: AuthRequest, res: Response) => {
  const body = readBody(req.body, FIELDS);

  const category = await Category.create({
    user: req.userId as string,
    name: readText(body.name, "Nom", 100),
    type: readCategoryType(body.type),
  });

  res.status(201).json(category);
};

export const getCategories = async (req: AuthRequest, res: Response) => {
  const categories = await Category.find({ user: req.userId as string });
  res.status(200).json(categories);
};

export const updateCategory = async (req: AuthRequest, res: Response) => {
  const filter = ownedFilter(req);
  const body = readBody(req.body, FIELDS);

  const changes: { name?: string; type?: CategoryType } = {};
  if (body.name !== undefined) changes.name = readText(body.name, "Nom", 100);
  if (body.type !== undefined) changes.type = readCategoryType(body.type);
  if (Object.keys(changes).length === 0) {
    throw new HttpError(400, "Aucune modification fournie");
  }

  const category = await Category.findOneAndUpdate(
    filter,
    { $set: changes },
    { returnDocument: "after", runValidators: true },
  );
  if (!category) throw notFound();

  res.status(200).json(category);
};

export const deleteCategory = async (req: AuthRequest, res: Response) => {
  const category = await Category.findOneAndDelete(ownedFilter(req));
  if (!category) throw notFound();

  res.status(200).json({ message: "Catégorie supprimée" });
};
