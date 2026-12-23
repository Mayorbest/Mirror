// Command admin gives or removes Mirror admin rights.
//
//	make admin email=you@example.com          # promote
//	make admin email=you@example.com role=user  # demote
package main

import (
	"context"
	"fmt"
	"os"
	"strings"
	"time"

	"mirror/api/internal/config"
	"mirror/api/internal/database"
)

func main() {
	if len(os.Args) < 2 {
		fmt.Println("usage: admin <email> [admin|user]")
		os.Exit(2)
	}
	email := strings.ToLower(strings.TrimSpace(os.Args[1]))
	role := "admin"
	if len(os.Args) > 2 {
		role = os.Args[2]
	}
	if role != "admin" && role != "user" {
		fmt.Println("role must be admin or user")
		os.Exit(2)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	config.LoadDotEnv()
	db, err := database.Connect(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		fmt.Println("database:", err)
		os.Exit(1)
	}
	defer db.Close()
	tag, err := db.Exec(ctx, `UPDATE users SET role = $2 WHERE email = $1`, email, role)
	if err != nil {
		fmt.Println("update:", err)
		os.Exit(1)
	}
	if tag.RowsAffected() == 0 {
		fmt.Println("no account with that email. Sign up in the web app first.")
		os.Exit(1)
	}
	fmt.Printf("%s is now %s. Refresh the web app to see the Admin link.\n", email, role)
}
