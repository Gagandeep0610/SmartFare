import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatINR } from "../../fare/fareEngine.js";

export default function FareTrajectoryChart({ trajectory }) {
  return (
    <div className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={trajectory}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="days_left" tickFormatter={(days) => `${days}d`} stroke="#64748b" fontSize={12} />
          <YAxis tickFormatter={formatINR} stroke="#64748b" fontSize={12} width={76} />
          <Tooltip formatter={(value) => [formatINR(value), "Predicted Fare"]} />
          <Area
            type="monotone"
            dataKey="predicted_fare_inr"
            stroke="#0284c7"
            strokeWidth={2.5}
            fill="#bae6fd"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
