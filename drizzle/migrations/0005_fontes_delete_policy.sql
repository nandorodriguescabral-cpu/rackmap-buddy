CREATE POLICY "Approved admins can delete fontes"
ON public.fontes
FOR DELETE
TO authenticated
USING (private.has_role(auth.uid(), 'admin'));