DELETE FROM communities
WHERE created_by IS NULL
  AND slug IN ('native-fashion', 'high-school-fashion', 'streetwear', 'culture-heritage', 'tailoring-club', 'beauty-hair', 'swim-lingerie');
