variable "my_ip" {
  description = "My public IPv4 address, allowed to SSH (e.g. 49.204.228.127/32)"
  type        = string
}

variable "key_name" {
  description = "Name of the existing EC2 key pair for SSH"
  type        = string
  default     = "DevSecOps-Key"
}

variable "instance_type" {
  description = "EC2 instance size"
  type        = string
  default     = "t3.micro"
}