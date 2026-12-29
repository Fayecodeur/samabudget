import { Response } from "express";
import Transaction from "../models/Transaction";
import Category from "../models/Category";
import { AuthRequest } from "../middlewares/authMiddleware";
import { HttpError } from "../utils/httpError";
import {
  readBody,
  readText,
  readAmount,
  readDate,
  readCategoryType,
  readObjectId,
  readQueryString,
  readQueryInt,
  escapeRegex,
  CategoryType,
} from "../utils/validation";

const FIELDS = ["type", "amount", "description", "category", "date"];
const SORT_FIELDS = ["date", "amount", "description"];
const notFound = () => new HttpError(404, "Transaction non trouvée");

const ownedFilter = (req: AuthRequest) => ({
  _id: readObjectId(req.params.id, "Transaction"),
  user: req.userId as string,
});

/** Refuse une catégorie inexistante ou appartenant à un autre compte. */
const readOwnCategory = async (
  value: unknown,
  userId: string,
): Promise<string> => {
  const id = readObjectId(value, "Catégorie");
  if (!(await Category.exists({ _id: id, user: userId }))) {
    throw new HttpError(400, "Catégorie invalide");
  }
  return id;
};

export const createTransaction = async (req: AuthRequest, res: Response) => {
  const userId = req.userId as string;
  const body = readBody(req.body, FIELDS);

  const transaction = await Transaction.create({
    user: userId,
    type: readCategoryType(body.type),
    amount: readAmount(body.amount),
    description: readText(body.description, "Description", 500),
    date: readDate(body.date),
    category: await readOwnCategory(body.category, userId),
  });

  res.status(201).json(transaction);
};

export const updateTransaction = async (req: AuthRequest, res: Response) => {
  const filter = ownedFilter(req);
  const body = readBody(req.body, FIELDS);

  const changes: {
    type?: CategoryType;
    amount?: number;
    description?: string;
    date?: Date;
    category?: string;
  } = {};
  if (body.type !== undefined) changes.type = readCategoryType(body.type);
  if (body.amount !== undefined) changes.amount = readAmount(body.amount);
  if (body.description !== undefined) {
    changes.description = readText(body.description, "Description", 500);
  }
  if (body.date !== undefined) changes.date = readDate(body.date);
  if (body.category !== undefined) {
    changes.category = await readOwnCategory(body.category, filter.user);
  }
  if (Object.keys(changes).length === 0) {
    throw new HttpError(400, "Aucune modification fournie");
  }

  const transaction = await Transaction.findOneAndUpdate(
    filter,
    { $set: changes },
    { returnDocument: "after", runValidators: true },
  );
  if (!transaction) throw notFound();

  res.status(200).json(transaction);
};

/** Ne complète que les catégories du propriétaire (données anciennes comprises). */
export const ownCategories = (userId: string) => ({
  path: "category",
  match: { user: userId },
});

export const getTransactions = async (req: AuthRequest, res: Response) => {
  const userId = req.userId as string;
  const search = readQueryString(req.query.search, "search");
  const type = readQueryString(req.query.type, "type");
  const category = readQueryString(req.query.category, "category");
  const sortBy = readQueryString(req.query.sortBy, "sortBy") || "date";
  const order = readQueryString(req.query.order, "order") || "desc";
  const page = readQueryInt(req.query.page, "page", 1, 1_000_000);
  const limit = readQueryInt(req.query.limit, "limit", 10, 10_000);

  if (!SORT_FIELDS.includes(sortBy)) {
    throw new HttpError(400, "sortBy : paramètre invalide");
  }
  if (order !== "asc" && order !== "desc") {
    throw new HttpError(400, "order : paramètre invalide");
  }

  const query: Record<string, unknown> = { user: userId };
  if (search) {
    query.description = { $regex: escapeRegex(search), $options: "i" };
  }
  if (type) query.type = readCategoryType(type);
  if (category) query.category = readObjectId(category, "Catégorie");

  const transactions = await Transaction.find(query)
    .populate(ownCategories(userId))
    .sort({ [sortBy]: order === "asc" ? 1 : -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  const total = await Transaction.countDocuments(query);

  res.status(200).json({
    transactions,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  });
};

export const resetAllTransactions = async (req: AuthRequest, res: Response) => {
  const result = await Transaction.deleteMany({ user: req.userId as string });

  res.status(200).json({
    message: "Toutes les transactions ont été supprimées",
    count: result.deletedCount,
  });
};

export const deleteTransaction = async (req: AuthRequest, res: Response) => {
  const transaction = await Transaction.findOneAndDelete(ownedFilter(req));
  if (!transaction) throw notFound();

  res.status(200).json({ message: "Transaction supprimée" });
};
