import { Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import DashboardLayout from "./layouts/DashboardLayout";

import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import NotFound from "./pages/NotFound";

import Customers from "./pages/customers/Customers";
import CustomerForm from "./pages/customers/CustomerForm";

import Categories from "./pages/categories/Categories";
import CategoryForm from "./pages/categories/CategoryForm";

import Products from "./pages/products/Products";
import ProductForm from "./pages/products/ProductForm";

import Orders from "./pages/orders/Orders";
import OrderForm from "./pages/orders/OrderForm";
import OrderView from "./pages/orders/OrderView";

import Payments from "./pages/payments/Payments";
import Revenue from "./pages/revenue/Revenue";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />

        <Route path="/customers" element={<Customers />} />
        <Route path="/customers/add" element={<CustomerForm />} />
        <Route path="/customers/edit/:id" element={<CustomerForm />} />

        <Route path="/categories" element={<Categories />} />
        <Route path="/categories/add" element={<CategoryForm />} />
        <Route path="/categories/edit/:id" element={<CategoryForm />} />

        <Route path="/products" element={<Products />} />
        <Route path="/products/add" element={<ProductForm />} />
        <Route path="/products/edit/:id" element={<ProductForm />} />

        <Route path="/orders" element={<Orders />} />
        <Route path="/orders/add" element={<OrderForm />} />
        <Route path="/orders/view/:id" element={<OrderView />} />

        <Route path="/payments" element={<Payments />} />
        <Route path="/revenue" element={<Revenue />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
